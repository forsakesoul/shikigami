package view

import (
	"fmt"
	"os"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// It is asked once on the Overview, and stands in the settings after that.
func TestAwake(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Awake
	if b.tt.HasText(w.Ask) {
		t.Fatal("asked again")
	}
	b.alter(func(x *desk.Snapshot) { x.Awake = &desk.Awake{Ask: true} })
	b.has(w.Ask, w.Why)
	b.click(w.Yes)
	b.settle()
	if x := b.m.snap.Peek().Awake; x == nil || !x.On || b.tt.HasText(w.Ask) {
		t.Fatalf("%+v", x)
	}
	b.turn(setGeneral)
	b.has(w.Setting, w.Sub)
	b.click(w.Setting)
	b.settle()
	if b.m.snap.Peek().Awake.On {
		t.Error("it cannot be switched off")
	}
	b.alter(func(x *desk.Snapshot) { x.Awake = nil }) // an older service, or no Mac
	if b.tt.HasText(w.Setting) {
		t.Error("a switch that does nothing")
	}
}

func TestAwakeShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range []string{"zh-Hans", "en", "ja", "es"} {
		for _, page := range []string{pageHome, pageSettings} {
			b := open(t, demo.Normal, page)
			b.speak(tag)
			if page == pageSettings {
				b.turn(setGeneral)
			}
			b.alter(func(x *desk.Snapshot) { x.Awake = &desk.Awake{Ask: true} })
			b.tt.Frame()
			shoot(t, fmt.Sprintf("%s/awake-%s-%s.png", dir, page, tag), b.tt.Image())
		}
	}
}
