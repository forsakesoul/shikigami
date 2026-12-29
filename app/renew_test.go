package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo"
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

// What a version brought is said at its first start, and not to somebody who
// has the app since today.
func TestBecame(t *testing.T) {
	file := filepath.Join(t.TempDir(), "version")
	for _, c := range []struct {
		now   string
		first bool
		want  string
	}{{"0.21.0", true, ""}, {"0.21.0", false, ""}, {"0.22.0", false, "0.22.0"}, {"0.22.0", false, ""}, {"0.21.0", false, ""}} {
		if got := became(file, c.now, c.first); got != c.want {
			t.Errorf("%s: %q", c.now, got)
		}
	}
	// From an app that did not note its version yet.
	if got := became(filepath.Join(t.TempDir(), "version"), "0.21.0", false); got != "0.21.0" {
		t.Error(got)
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
