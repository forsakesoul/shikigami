package main

import (
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"syscall"
	"testing"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/words"
)

func TestMayRenew(t *testing.T) {
	const night = 8 * time.Hour
	for _, c := range []struct {
		name string
		use  inUse
		want bool
	}{
		{"closed, somebody types elsewhere", inUse{away: 5 * time.Second}, false},
		{"closed, nobody at the Mac", inUse{away: 2 * time.Minute}, true},
		{"open, just looked away", inUse{window: true, away: 5 * time.Minute}, false},
		{"open, away for a coffee", inUse{window: true, away: 16 * time.Minute}, true},
		{"open behind another app, a short pause", inUse{window: true, away: 2 * time.Minute, behind: 20 * time.Minute}, true},
		{"open behind another app that is used", inUse{window: true, away: time.Second, behind: night}, false},
		{"left in a text field", inUse{window: true, typing: true, away: 30 * time.Minute, behind: night}, false},
		{"left in a text field, over night", inUse{window: true, typing: true, away: night}, true},
		{"an answer is not sent, or a question open", inUse{window: true, unsaved: true, away: night}, false},
		{"the panel is open", inUse{panel: true, away: night}, false},
		{"a phone waits to be let in", inUse{pairing: true, away: night}, false},
	} {
		if got := c.use.mayRenew(); got != c.want {
			t.Errorf("%s: %v", c.name, got)
		}
	}
}

// The next look is when its turn comes, and at the latest in an hour.
func TestPause(t *testing.T) {
	now := time.Now()
	for due, want := range map[time.Duration]time.Duration{2 * time.Hour: time.Hour, 20 * time.Minute: 20 * time.Minute, -time.Hour: time.Minute} {
		if got := (&updates{due: now.Add(due)}).pause(now); got != want {
			t.Errorf("%v: %v", due, got)
		}
	}
	if got := (&updates{}).pause(now); got != time.Hour {
		t.Error(got)
	}
}

func TestWithdrawn(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/gone" {
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer s.Close()
	if withdrawn(t.Context(), s.URL+"/there") || !withdrawn(t.Context(), s.URL+"/gone") || withdrawn(t.Context(), "http://127.0.0.1:1/") {
		t.Error("only a page that is gone counts")
	}
}

func TestRenewArgs(t *testing.T) {
	if got := renewArgs("mail", backOpen); !slices.Equal(got, []string{"-renewed", "open", "-page", "mail"}) {
		t.Error(got)
	}
}

// What a version brought is said until it was seen, each thing once, and not
// to somebody who has the app since today.
func TestUnsaid(t *testing.T) {
	news := words.For("en").Update.News
	news["9.0.0"], news["9.1.0"] = "home: A\nB", "home: A\nC"
	defer delete(news, "9.0.0")
	defer delete(news, "9.1.0")
	file := filepath.Join(t.TempDir(), "news.json")
	for _, c := range []struct {
		version string
		seen    bool
		lines   string
	}{{"9.0.0", false, "9.0.0:0 9.0.0:1"}, {"9.0.0", true, "9.0.0:0 9.0.0:1"}, {"9.0.0", false, ""}, {"9.1.0", true, "9.1.0:1"}, {"9.1.0", false, ""}} {
		_, lines, said := unsaid(file, "", c.version, false)
		if lines != c.lines {
			t.Errorf("%s: %q", c.version, lines)
		}
		if c.seen {
			said()
		}
	}
	file = filepath.Join(t.TempDir(), "news.json")
	for _, first := range []bool{true, false} {
		if _, lines, _ := unsaid(file, "", "9.0.0", first); lines != "" {
			t.Error("told somebody new:", lines)
		}
	}
}

// Whoever skipped versions is told of all of them, the newest first, until it
// was seen, also when the app starts again before that.
func TestUnsaidOfAll(t *testing.T) {
	news := words.For("en").Update.News
	for v, x := range map[string]string{"9.0.0": "home: A", "9.1.0": "home: B", "9.2.0": "home: C\nD", "9.3.0": "home: E"} {
		news[v] = x
		defer delete(news, v)
	}
	dir := t.TempDir()
	file, version := filepath.Join(dir, "news.json"), filepath.Join(dir, "version")
	if was := noteVersion(version, "9.0.0"); was != "" {
		t.Error(was)
	}
	const all = "9.2.0:0 9.2.0:1 9.1.0:0"
	var said func()
	for range 2 {
		var lines string
		if _, lines, said = unsaid(file, noteVersion(version, "9.2.0"), "9.2.0", false); lines != all {
			t.Errorf("%q", lines)
		}
	}
	said()
	if _, lines, _ := unsaid(file, noteVersion(version, "9.2.0"), "9.2.0", false); lines != "" {
		t.Error("said again:", lines)
	}
	if _, lines, _ := unsaid(file, noteVersion(version, "9.1.0"), "9.1.0", false); lines != "" {
		t.Error("put back to the one before:", lines)
	}
}

// A whole day without a quiet moment, and then not in the middle of something.
func TestMaySay(t *testing.T) {
	quiet := inUse{window: true, away: 10 * time.Second}
	typing, busy, begun := quiet, quiet, quiet
	typing.typing, busy.away, begun.unsaved = true, time.Second, true
	if quiet.maySay(time.Hour) || !quiet.maySay(25*time.Hour) || typing.maySay(25*time.Hour) || busy.maySay(25*time.Hour) || begun.maySay(25*time.Hour) {
		t.Error("at the wrong time")
	}
}

func TestWhy(t *testing.T) {
	for want, err := range map[string]error{
		"space": fmt.Errorf("mygo: %w", &os.PathError{Err: syscall.ENOSPC}), "place": &os.PathError{Err: syscall.EACCES},
		"net": errors.Join(nil, &url.Error{Op: "Get", Err: &net.OpError{Err: errors.New("no route")}}), "other": errors.New("x"),
	} {
		if got := why(err); got != want {
			t.Errorf("%s: %s", want, got)
		}
	}
	if share(1, 0) != 0 || share(5, 10) != 50 {
		t.Error("share")
	}
}

// GitHub lists 0.8.0 before 0.15.0 when both came out on one day. Whoever had
// 0.8.0 was told that there was nothing newer.
func TestByVersion(t *testing.T) {
	t.Cleanup(func() { mygo.Updater.SetPrereleases(false) })
	byVersion()
	if !mygo.Updater.Prereleases() {
		t.Error("a check takes the first release of the list, not the highest version")
	}
}

func TestKeepIn(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "a", "Shikigami")
	if first, err := keepIn(dir); err != nil || !first {
		t.Fatal(first, err)
	}
	if err := os.WriteFile(filepath.Join(dir, "updater.json"), []byte("{}"), 0o644); err != nil {
		t.Fatal(err)
	}
	if first, err := keepIn(dir); err != nil || first {
		t.Fatal(first, err)
	}
}
