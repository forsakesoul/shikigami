package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"
)

// resume loads the files of an update so that what arrived stays when the
// connection breaks: it goes on from there, in this download or in the next
// one, also after the app started again. The updater itself would begin anew.
// Whether a file is right is for the updater to say, which checks its signature.
type resume struct {
	base  http.RoundTripper
	dir   string          // of what is not complete yet
	waits []time.Duration // before each try to go on without a byte in between
	stall time.Duration   // a connection that sends nothing for so long is dead

	got atomic.Int64           // bytes that came over the network
	cut atomic.Pointer[string] // the file whose connection broke for good
}

func newResume(base http.RoundTripper, dir string) *resume {
	return &resume{base: base, dir: dir, waits: []time.Duration{time.Second, 3 * time.Second, 10 * time.Second}, stall: 20 * time.Second}
}

var errCut = errors.New("the connection broke, and the rest is loaded later")

// install runs one installation, and again for as long as more of it arrives.
func (r *resume) install(ctx context.Context, once func() error) error {
	for {
		r.cut.Store(nil)
		had := r.got.Load()
		err := once()
		if err == nil || r.cut.Load() == nil || r.got.Load() == had || ctx.Err() != nil {
			return err
		}
	}
}

func (r *resume) RoundTrip(req *http.Request) (*http.Response, error) {
	url, name := req.URL.String(), path.Base(req.URL.Path)
	if req.Method != http.MethodGet || !strings.HasSuffix(name, ".delta") && !strings.HasSuffix(name, ".tar.gz") {
		return r.base.RoundTrip(req)
	}
	// The updater takes the whole app when its delta fails. A broken connection
	// is no reason to load that much more.
	if c := r.cut.Load(); c != nil && *c != url {
		return nil, errCut
	}
	if err := os.MkdirAll(r.dir, 0o755); err != nil {
		return nil, err
	}
	// The names carry the version, so there is one file for each of them.
	part := filepath.Join(r.dir, name+".part")
	if all, err := filepath.Glob(filepath.Join(r.dir, "*.part")); err == nil {
		for _, old := range all {
			if old != part {
				_ = os.Remove(old)
			}
		}
	}
	f, err := os.OpenFile(part, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return nil, err
	}
	b := &rest{r: r, req: req, url: url, f: f}
	if s, err := f.Stat(); err == nil {
		b.have = s.Size()
	}
	res, err := b.ask(b.have)
	if err == nil && b.have > 0 && res.StatusCode != http.StatusPartialContent {
		// Not the file that this began with, or one without parts: all of it.
		_ = res.Body.Close()
		if err = f.Truncate(0); err == nil {
			b.have = 0
			res, err = b.ask(0)
		}
	}
	if err != nil {
		_ = f.Close()
		return nil, err
	}
	if res.StatusCode != http.StatusOK && res.StatusCode != http.StatusPartialContent {
		_ = f.Close()
		return res, nil
	}
	b.body, b.all = res.Body, -1
	if res.ContentLength >= 0 {
		b.all = b.have + res.ContentLength
	}
	return &http.Response{Status: "200 OK", StatusCode: http.StatusOK, Proto: res.Proto, ProtoMajor: res.ProtoMajor, ProtoMinor: res.ProtoMinor,
		Header: http.Header{}, ContentLength: b.all, Body: b, Request: req}, nil
}

// rest is a file as one stream: what was there already, and then the network.
type rest struct {
	r    *resume
	req  *http.Request
	url  string
	f    *os.File
	at   int64 // read so far
	have int64 // what is in f
	all  int64 // -1 when nobody said
	body io.ReadCloser
	drop context.CancelFunc
	idle *time.Timer
	try  int
	done bool
}

// ask requests the file from there on.
func (b *rest) ask(from int64) (*http.Response, error) {
	ctx, cancel := context.WithCancel(b.req.Context())
	req := b.req.Clone(ctx)
	if from > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", from))
	}
	b.hangUp()
	b.drop, b.idle = cancel, time.AfterFunc(b.r.stall, cancel)
	// GitHub sends to its store with an address that is good for minutes, so
	// every try begins with the one that lasts.
	c := &http.Client{Transport: b.r.base, CheckRedirect: func(to *http.Request, via []*http.Request) error {
		if len(via) >= 10 || to.URL.Scheme != "https" && via[0].URL.Scheme == "https" {
			return errors.New("refusing the redirect")
		}
		return nil
	}}
	res, err := c.Do(req)
	if err == nil && res.StatusCode == http.StatusPartialContent && !strings.HasPrefix(res.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", from)) {
		_ = res.Body.Close()
		err = errors.New("not the part that was asked for")
	}
	return res, err
}

func (b *rest) hangUp() {
	if b.body != nil {
		_ = b.body.Close()
		b.body = nil
	}
	if b.drop != nil {
		b.idle.Stop()
		b.drop()
	}
}

func (b *rest) Read(p []byte) (int, error) {
	if b.at < b.have {
		n, err := b.f.ReadAt(p[:min(int64(len(p)), b.have-b.at)], b.at)
		b.at += int64(n)
		if n > 0 {
			err = nil
		}
		return n, err
	}
	for {
		var err error
		if b.body == nil {
			err = b.again()
		} else {
			var n int
			n, err = b.body.Read(p)
			if n > 0 {
				b.idle.Reset(b.r.stall)
				if _, err := b.f.WriteAt(p[:n], b.at); err != nil {
					return 0, err
				}
				b.at, b.have, b.try = b.at+int64(n), b.have+int64(n), 0
				b.r.got.Add(int64(n))
				return n, nil // what else it said, it says again
			}
			if err == io.EOF && (b.all < 0 || b.at >= b.all) {
				b.done = true
				return 0, io.EOF
			}
		}
		if err == nil {
			continue
		}
		b.hangUp()
		if err == io.EOF {
			err = io.ErrUnexpectedEOF
		}
		if b.try >= len(b.r.waits) || b.req.Context().Err() != nil {
			b.r.cut.Store(&b.url)
			return 0, err
		}
		select {
		case <-b.req.Context().Done():
		case <-time.After(b.r.waits[b.try]):
		}
		b.try++
	}
}

// again opens the connection anew where the last one ended.
func (b *rest) again() error {
	res, err := b.ask(b.at)
	if err != nil {
		return err
	}
	if want := http.StatusPartialContent; b.at > 0 && res.StatusCode != want || b.at == 0 && res.StatusCode != http.StatusOK {
		_ = res.Body.Close()
		return fmt.Errorf("going on with %s: %s", path.Base(b.url), res.Status)
	}
	b.body = res.Body
	return nil
}

// Close keeps what is not complete for the next time.
func (b *rest) Close() error {
	b.hangUp()
	err := b.f.Close()
	if b.done {
		_ = os.Remove(b.f.Name())
	}
	return err
}
