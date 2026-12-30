package link

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// comes gives the client a shikigami that came with the app: a script that
// notes how it is run and ends as told.
func comes(t *testing.T, c *Client, version, script string) (calls func() string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("nothing comes with the app there")
	}
	was := prefixes
	t.Cleanup(func() { prefixes = was })
	prefixes = nil
	dir := t.TempDir()
	log := filepath.Join(dir, "log")
	if err := os.WriteFile(filepath.Join(dir, "shikigami-arm64"), []byte("#!/bin/sh\necho \"$*\" >> '"+log+"'\n"+script+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "version"), []byte(version+"\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if c.Bundled = bundledIn(dir, "arm64"); c.Bundled.Version != version {
		t.Fatal(c.Bundled)
	}
	return func() string { b, _ := os.ReadFile(log); return strings.TrimSpace(string(b)) }
}

func TestBundledIn(t *testing.T) {
	if (bundledIn(t.TempDir(), "arm64") != Bundled{}) {
		t.Error("a build without one")
	}
}

// The first start needs no press and no network.
func TestBundledFirst(t *testing.T) {
	c := prepare(t, "ok")
	here, mark := c.Locate, filepath.Join(t.TempDir(), "there")
	c.Locate = func() (Command, error) {
		if _, err := os.Stat(mark); err != nil {
			return Command{}, errors.New("none")
		}
		return here()
	}
	c.Fetch = func(context.Context) error { t.Error("loaded"); return nil }
	calls := comes(t, c, "1.0.0", "touch '"+mark+"'")
	c.Start()
	t.Cleanup(c.Close)
	if _, err := c.Load(within(t)); err != nil {
		t.Fatal(err)
	}
	if calls() != "_place" {
		t.Error(calls())
	}
}

// When it cannot be put there, the user is asked as before, and it is loaded.
func TestBundledFails(t *testing.T) {
	c := prepare(t, "ok")
	here := c.Locate
	var fetched atomic.Int32
	c.Locate = func() (Command, error) {
		if fetched.Load() == 0 {
			return Command{}, errors.New("none")
		}
		return here()
	}
	c.Fetch = func(context.Context) error { fetched.Add(1); return nil }
	calls := comes(t, c, "1.0.0", "exit 2")
	c.Start()
	t.Cleanup(c.Close)
	if _, err := c.Load(within(t)); !errors.Is(err, desk.Missing) {
		t.Fatal(err)
	}
	if _, err := c.Do(within(t), desk.Action{Do: desk.Begin}); err != nil || fetched.Load() != 1 {
		t.Error(err, fetched.Load())
	}
	if calls() != "_place\n_place" {
		t.Error(calls())
	}
}

// One that is too old is replaced from the app; when that one is not older or
// belongs to Homebrew, it is updated as before.
func TestBundledReplaces(t *testing.T) {
	for _, script := range []string{"touch \"$FAKE_FILE\"", "exit 77", "exit 76"} {
		c, ctx := prepare(t, "old"), within(t)
		calls := comes(t, c, "1.2.3", script)
		c.Start()
		t.Cleanup(c.Close)
		if _, err := c.Load(ctx); !errors.Is(err, desk.TooOld) {
			t.Fatal(err)
		}
		if _, err := c.Do(ctx, desk.Action{Do: desk.Retry}); err != nil {
			t.Fatal(err)
		}
		c.shows(t, func(x desk.Snapshot) bool { return x.Version == "1.2.3" })
		how, _ := c.Locate()
		if calls() != "_place "+how.Args[0] {
			t.Error(calls())
		}
	}
}

// A newer one that came with an update of the app goes in by itself, in a quiet
// moment and once; not where the user chose no updates, and never an older one.
func TestBundledCatchesUp(t *testing.T) {
	for _, x := range []struct {
		version string
		auto    bool
		want    string
	}{{"9.0.0", true, "_place --quietly "}, {"9.0.0", false, ""}, {"0.1.0", true, ""}} {
		c := prepare(t, "ok")
		c.Renews = func() bool { return x.auto }
		calls := comes(t, c, x.version, "exit 75")
		c.Start()
		t.Cleanup(c.Close)
		c.shows(t, func(s desk.Snapshot) bool { return s.Behind == desk.UpToDate })
		how, _ := c.Locate()
		want := x.want
		if want != "" {
			want += how.Args[0]
			for ctx := within(t); calls() == "" && ctx.Err() == nil; {
				time.Sleep(10 * time.Millisecond)
			}
		}
		time.Sleep(100 * time.Millisecond)
		if calls() != want {
			t.Errorf("%s %v: %q", x.version, x.auto, calls())
		}
	}
}
