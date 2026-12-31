package view

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// What the user has to allow stands with what waits for them, until they say
// that it is done.
func TestAllowOnCall(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageHome)
		b.speak(tag)
		b.tt = ui.NewTester(b.m.Main, 1080, 3000)
		b.settle()
		w := b.m.T.Menu
		if b.tt.HasText(w.Held) {
			t.Fatal(tag, "asks for nothing")
		}
		b.alter(func(s *desk.Snapshot) { s.Held, s.Asks, s.Blocked, s.Awaits = time.Now(), nil, nil, nil })
		b.settle()
		if !b.tt.HasText(w.HeldHow) || !b.tt.HasText(w.HeldSettings) || b.tt.HasText(b.m.T.NothingWaits) {
			t.Fatal(tag, "does not say what to allow")
		}
		b.click(w.HeldAgain)
		if b.tt.HasText(w.Held) {
			t.Error(tag, "is still there")
		}
	}
}

// Only a shikigami that can show on-call gets the item.
func TestWatchItem(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	if label, _ := b.m.WatchItem(nil); label == "" || b.m.Glance().Watch != label {
		t.Error("no item")
	}
	b.alter(func(s *desk.Snapshot) { s.Screen = false })
	b.settle()
	if label, _ := b.m.WatchItem(nil); label != "" {
		t.Error(label)
	}
}
