package view

import (
	"image"
	"maps"
	"os"
	"path/filepath"
	"testing"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestIslandShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	kinds := maps.Clone(islandKinds)
	kinds["slim"] = Setting{Slim: true}
	for _, lang := range words.Tags {
		for kind, set := range kinds {
			for _, dark := range []bool{false, true} {
				b := openIsland(t, demo.Normal, lang)
				b.tt.SetNativeGlass(kind != "right")
				b.tt.SetDark(dark)
				b.tt.SetScale(2)
				b.x.Where = func() Setting { return set }
				b.x.place()
				var all []image.Image
				shot := func() {
					b.tt.Advance(time.Second)
					all = append(all, onScreen(b, set, dark, 420))
				}
				shot()
				b.tt.MoveTo(ui.Point{X: IslandWidth / 2, Y: 10})
				b.x.show(full)
				shot()
				b.x.at.Set("ask:a6")
				shot()
				b.click(b.m.T.AgreeDots)
				shot()
				b.x.sure.Set(nil)
				b.x.over = false
				b.x.rest()
				shot()
				b.alter(func(s *desk.Snapshot) { s.Asks, s.Blocked, s.Awaits = nil, nil, nil })
				b.x.done.Set(true)
				b.x.stage.Set(peek)
				shot()
				name := "island-" + lang + "-" + kind
				if dark {
					name += "-dark"
				}
				shoot(t, filepath.Join(dir, name+".png"), grid(all, 2))
			}
		}
	}
}

// The setting, in every language.
func TestPlaceShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range words.Tags {
		for _, dark := range []bool{false, true} {
			b := open(t, demo.Normal, pageSettings)
			b.m.Speak(words.For(lang))
			b.m.PlaceIsland = func(IslandPlace) error { return nil }
			b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.Decide = desk.OnIsland; s.Notify = &n })
			b.tt.Close()
			b.tt = ui.NewTester(func() {
				ui.Column().Style(s.Padding(16), s.Width(760)).Children(b.m.noticeSection)
			}, 792, 900)
			b.tt.SetDark(dark)
			b.settle()
			name := "place-" + lang
			if dark {
				name += "-dark"
			}
			shoot(t, filepath.Join(dir, name+".png"), b.tt.Image())
		}
	}
}
