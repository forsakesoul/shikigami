package link

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
)

func TestLog(t *testing.T) {
	l := &Log{Path: filepath.Join(t.TempDir(), "oncall", "app.log")}
	l.Add("act:pp-set", "failed", "no 「小林」\nover two lines")
	b, err := os.ReadFile(l.Path)
	if err != nil || !strings.HasSuffix(string(b), " act:pp-set failed over two lines\n") {
		t.Fatalf("%q %v", b, err)
	}
	if at, _ := os.Stat(l.Path); runtime.GOOS != "windows" && at.Mode().Perm() != 0o600 {
		t.Error(at.Mode())
	}
	for range 2000 {
		l.Add("confirm", "late", strings.Repeat("word ", 20))
	}
	b, _ = os.ReadFile(l.Path)
	if len(b) > logMax || len(b) < logMax/3 || !strings.HasPrefix(string(b), "20") || !strings.HasSuffix(string(b), "\n") {
		t.Errorf("%d bytes, begins %q", len(b), b[:20])
	}
	(*Log)(nil).Add("a", "b", "c") // a log is not needed
}

// What the service says is kept, and without an answer it is not called undone.
func TestWhy(t *testing.T) {
	c, ctx := start(t, "ok"), within(t)
	c.Log = &Log{Path: filepath.Join(t.TempDir(), "app.log")}
	var failed *desk.Failed
	_, err := c.Do(ctx, desk.Action{Do: desk.Hold, ID: "why"})
	if !errors.As(err, &failed) || failed.Code != "failed" || failed.Reason != "小林: disk full" || failed.Maybe {
		t.Fatalf("%+v", err)
	}
	_, err = c.Do(ctx, desk.Action{Do: desk.Hold, ID: "maybe"})
	if !errors.As(err, &failed) || !failed.Maybe {
		t.Fatalf("%+v", err)
	}
	_, err = c.Do(ctx, desk.Action{Do: "off", ID: "c1"}) // the service ends
	if !errors.As(err, &failed) || failed.Code != "lost" || !failed.Maybe {
		t.Fatalf("%+v", err)
	}
	b, _ := os.ReadFile(c.Log.Path)
	if s := string(b); !strings.Contains(s, " act:hold failed disk full\n") || !strings.Contains(s, " act:off lost\n") || strings.Contains(s, "小林") {
		t.Errorf("%q", s)
	}
	n := len(b)
	c.Log.App(err) // it is there already
	if b, _ = os.ReadFile(c.Log.Path); len(b) != n {
		t.Error("noted twice")
	}
}

func TestUnanswered(t *testing.T) {
	for _, x := range []struct {
		m     map[string]any
		maybe bool
	}{
		{map[string]any{"do": "act"}, true}, {map[string]any{"do": "confirm"}, true}, {map[string]any{"do": "shift"}, true},
		{map[string]any{"do": "join", "step": "connect"}, true}, {map[string]any{"do": "join", "step": "where"}, false},
		{map[string]any{"do": "find"}, false}, {map[string]any{"do": "free", "keep": false}, false},
	} {
		var failed *desk.Failed
		if err := unanswered(x.m, context.DeadlineExceeded); !errors.As(err, &failed) || failed.Maybe != x.maybe || failed.Code != "late" {
			t.Errorf("%v: %+v", x.m, err)
		}
	}
	if err := unanswered(map[string]any{"do": "act"}, context.Canceled); err != context.Canceled {
		t.Error(err)
	}
}
