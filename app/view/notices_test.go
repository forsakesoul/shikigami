package view

import (
	"context"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestNoticeSettings(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	w := b.m.T.Notify
	b.has(w.Decide, w.Fault, w.FYI, w.How[desk.Banner], w.How[desk.List], "23:00", "8:00")
	if b.tt.HasText(w.Denied) {
		t.Error("says that there are none")
	}
	b.click(w.Lark)
	if b.m.snap.Peek().Notify.Lark {
		t.Error("still goes to Lark")
	}
	b.click(w.TryIt)
	b.has(w.Tried)
	b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.From, n.To = 9, 9; s.Notify = &n })
	b.settle()
	b.has(w.NeverQuiet)
	// An older service, or a phone.
	b.alter(func(s *desk.Snapshot) { s.Notify = nil })
	b.settle()
	if b.tt.HasText(w.Decide) || b.tt.HasText(w.Denied) {
		t.Errorf("%q", b.tt.Texts())
	}
}

// Without Lark the app that stands in is named, and can be turned off.
func TestNoticeOwnChat(t *testing.T) {
	b := open(t, demo.NoLark, pageSettings)
	w := b.m.T.Notify
	b.alter(func(s *desk.Snapshot) {
		s.Notify = &desk.Notify{Decide: desk.Banner, Fault: desk.Banner, FYI: desk.List, Lark: true}
	})
	b.settle()
	b.has(w.Denied, w.DeniedIsland)
	if b.tt.HasText(w.Lark) || b.tt.HasText(w.Away("WeChat")) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.App = "WeChat"; s.Notify = &n })
	b.settle()
	b.click(w.Away("WeChat"))
	if b.m.snap.Peek().Notify.Lark {
		t.Error("still goes to WeChat")
	}
}

// When macOS shows none, both pages say so and lead to the switch.
func TestNoticesDenied(t *testing.T) {
	for _, page := range []string{pageHome, pageSettings} {
		b := open(t, demo.Normal, page)
		asked := 0
		b.m.AllowNotices = func() { asked++ }
		b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.Allowed, n.Decide = false, desk.Banner; s.Notify = &n })
		b.settle()
		b.has(b.m.T.Notify.Denied)
		b.click(b.m.T.Notify.Allow)
		if asked != 1 {
			t.Error(page, asked)
		}
	}
}

// A click on a notification shows the whole request, and agrees to nothing.
func TestAskFromNotice(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	a := b.m.snap.Peek().Asks[0]
	b.m.Go(pageHome)
	b.m.Ask(a.ID)
	b.settle()
	if q := b.m.question.Peek(); q == nil || q.Detail != a.Text {
		t.Fatalf("%+v", q)
	}
	if s, _ := b.d.Load(context.Background()); len(s.Asks) != len(b.m.snap.Peek().Asks) {
		t.Error("agreed at once")
	}
	b.m.Fail(desk.ErrGone)
	b.settle()
	b.has(b.m.T.Gone)
}

func TestNoticeShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		w, h             float32
		dark, denied     bool
	}{
		{"notify", "zh-Hans", pageSettings, 1080, 900, false, false}, {"notify-dark", "zh-Hans", pageSettings, 1080, 900, true, true},
		{"notify-es", "es", pageSettings, 860, 900, false, true}, {"notify-en", "en", pageSettings, 860, 900, false, false}, {"notify-ja", "ja", pageSettings, 860, 900, false, true}, {"notify-home", "zh-Hans", pageHome, 1080, 760, false, true},
	} {
		b := open(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, x.w, x.h)
		b.tt.SetDark(x.dark)
		b.settle()
		b.alter(func(s *desk.Snapshot) {
			n := *s.Notify
			n.Allowed = !x.denied
			if x.denied {
				n.Decide = desk.Banner
			}
			s.Notify = &n
		})
		f, err := os.Create(filepath.Join(dir, x.name+".png"))
		if err != nil {
			t.Fatal(err)
		}
		if err := png.Encode(f, b.tt.Image()); err != nil {
			t.Fatal(err)
		}
		_ = f.Close()
	}
}
