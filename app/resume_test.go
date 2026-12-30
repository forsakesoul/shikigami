package main

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// flaky serves one file, and hangs up after each so many bytes.
type flaky struct {
	file   []byte
	after  int
	whole  bool // knows no parts
	down   bool
	ranges []string
	paths  []string
}

func (s *flaky) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.paths, s.ranges = append(s.paths, r.URL.Path), append(s.ranges, r.Header.Get("Range"))
	if s.down {
		panic(http.ErrAbortHandler)
	}
	if strings.HasPrefix(r.URL.Path, "/release/") {
		http.Redirect(w, r, "/store/1", http.StatusFound) // as GitHub does
		return
	}
	from := 0
	if x, ok := strings.CutPrefix(r.Header.Get("Range"), "bytes="); ok && !s.whole {
		from, _ = strconv.Atoi(strings.TrimSuffix(x, "-"))
		if from >= len(s.file) {
			w.WriteHeader(http.StatusRequestedRangeNotSatisfiable)
			return
		}
		w.Header().Set("Content-Range", "bytes "+strconv.Itoa(from)+"-"+strconv.Itoa(len(s.file)-1)+"/"+strconv.Itoa(len(s.file)))
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(s.file)-from))
	if from > 0 {
		w.WriteHeader(http.StatusPartialContent)
	}
	end := min(len(s.file), from+s.after)
	_, _ = w.Write(s.file[from:end])
	if end < len(s.file) {
		w.(http.Flusher).Flush()
		panic(http.ErrAbortHandler)
	}
}

func serve(t *testing.T, after int) (*flaky, *resume, func(name string) ([]byte, error)) {
	s := &flaky{file: bytes.Repeat([]byte("0123456789"), 1000), after: after}
	web := httptest.NewServer(s)
	t.Cleanup(web.Close)
	r := newResume(http.DefaultTransport, t.TempDir())
	r.waits = []time.Duration{time.Millisecond, time.Millisecond}
	return s, r, func(name string) ([]byte, error) {
		res, err := (&http.Client{Transport: r}).Get(web.URL + "/release/" + name)
		if err != nil {
			return nil, err
		}
		defer res.Body.Close()
		return io.ReadAll(res.Body)
	}
}

func parts(r *resume) []string {
	all, _ := filepath.Glob(filepath.Join(r.dir, "*"))
	return all
}

func TestResumeWithinOneDownload(t *testing.T) {
	s, r, get := serve(t, 3000)
	got, err := get("a.delta")
	if err != nil || !bytes.Equal(got, s.file) {
		t.Fatal(len(got), err)
	}
	if n := strings.Join(s.ranges, ","); !strings.Contains(n, "bytes=3000-") || !strings.Contains(n, "bytes=9000-") {
		t.Error("it did not go on where it stopped:", n)
	}
	if r.got.Load() != int64(len(s.file)) || len(parts(r)) != 0 {
		t.Error("loaded twice, or left behind:", r.got.Load(), parts(r))
	}
}

func TestResumeLater(t *testing.T) {
	s, r, get := serve(t, 4000)
	r.waits = nil // the network is gone for long
	if _, err := get("a.delta"); err == nil {
		t.Fatal("it was cut")
	}
	// The updater turns to the whole app now, which would cost far more.
	if _, err := get("a.tar.gz"); !errors.Is(err, errCut) {
		t.Error(err)
	}
	next := newResume(http.DefaultTransport, r.dir) // the app started again
	next.waits = []time.Duration{0, 0, 0}
	*r = resume{base: next.base, dir: next.dir, waits: next.waits, stall: next.stall}
	got, err := get("a.delta")
	if err != nil || !bytes.Equal(got, s.file) || r.got.Load() != 6000 {
		t.Error(len(got), err, r.got.Load())
	}
}

func TestResumeStartsOver(t *testing.T) {
	s, r, get := serve(t, 1<<20)
	// More than there is, as from a file of the same name that was replaced.
	if err := os.WriteFile(filepath.Join(r.dir, "a.delta.part"), make([]byte, 20000), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(r.dir, "old.delta.part"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got, err := get("a.delta"); err != nil || !bytes.Equal(got, s.file) || len(parts(r)) != 0 {
		t.Error(len(got), err, parts(r))
	}
	// A server without parts sends all of it.
	s.whole = true
	if err := os.WriteFile(filepath.Join(r.dir, "a.delta.part"), []byte("zzz"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got, err := get("a.delta"); err != nil || !bytes.Equal(got, s.file) {
		t.Error(len(got), err)
	}
}

// As long as something arrives it goes on; without a network it ends and says so.
func TestResumeInstall(t *testing.T) {
	s, r, get := serve(t, 2500)
	r.waits = nil
	var got []byte
	times := 0
	err := r.install(t.Context(), func() (err error) { times++; got, err = get("a.delta"); return err })
	if err != nil || !bytes.Equal(got, s.file) || times != 4 {
		t.Error(len(got), err, times)
	}
	s.down, times = true, 0
	if err := r.install(t.Context(), func() error { times++; _, err := get("b.delta"); return err }); err == nil || times != 1 {
		t.Error(err, times)
	}
	other := errors.New("signature")
	if err := r.install(t.Context(), func() error { return other }); err != other {
		t.Error(err)
	}
}

func TestResumeStall(t *testing.T) {
	hang := make(chan struct{})
	n := 0
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if n++; n > 1 {
			w.Header().Set("Content-Range", "bytes 3-5/6")
			w.WriteHeader(http.StatusPartialContent)
			_, _ = io.WriteString(w, "def")
			return
		}
		w.Header().Set("Content-Length", "6")
		_, _ = io.WriteString(w, "abc")
		w.(http.Flusher).Flush()
		<-hang
	}))
	defer web.Close()
	defer close(hang)
	r := newResume(http.DefaultTransport, t.TempDir())
	r.stall, r.waits = 100*time.Millisecond, []time.Duration{0}
	res, err := (&http.Client{Transport: r}).Get(web.URL + "/a.delta")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if got, err := io.ReadAll(res.Body); err != nil || string(got) != "abcdef" {
		t.Error(string(got), err)
	}
}
