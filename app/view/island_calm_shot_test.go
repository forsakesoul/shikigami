package view

import (
	"image"
	"image/color"
	"image/draw"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// onScreen puts the island on something like a screen: a menu bar, a notch if
// there is one, and a window with its title below.
func onScreen(in image.Image, set Setting, dark bool, height int) image.Image {
	b := in.Bounds()
	k := b.Dx() / IslandWidth
	out := image.NewRGBA(image.Rect(0, 0, b.Dx(), height*k))
	fill := func(x, y, w, h int, c color.Color) {
		draw.Draw(out, image.Rect(x*k, y*k, (x+w)*k, (y+h)*k), image.NewUniform(c), image.Point{}, draw.Over)
	}
	page, bar, title, ink := color.RGBA{250, 250, 251, 255}, color.RGBA{214, 224, 238, 255}, color.RGBA{232, 233, 236, 255}, color.RGBA{120, 124, 132, 255}
	if dark {
		page, bar, title, ink = color.RGBA{30, 31, 34, 255}, color.RGBA{44, 50, 64, 255}, color.RGBA{46, 47, 51, 255}, color.RGBA{150, 154, 162, 255}
	}
	top := int(set.Bar)
	if set.notched() {
		top = int(set.Notch[1])
	}
	fill(0, 0, IslandWidth, height, page)
	fill(0, 0, IslandWidth, top, bar)
	fill(0, top, IslandWidth, 30, title)
	for i := range 5 {
		fill(16+i*38, top/2-2, 26, 5, ink) // menus
	}
	fill(IslandWidth/2-46, top+13, 92, 5, ink) // the title of a window
	if set.notched() {
		fill(IslandWidth/2-int(set.Notch[0])/2, 0, int(set.Notch[0]), top-2, color.Black)
	}
	draw.Draw(out, out.Bounds(), in, b.Min, draw.Over)
	return out
}

func TestIslandCalmShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	calm := func(s *desk.Snapshot) { s.Asks, s.Blocked, s.Awaits, s.Waiting = nil, nil, nil, nil }
	states := []struct {
		name  string
		scene demo.Scene
		do    func(b *islandBench)
	}{
		{"1-idle", demo.Normal, func(b *islandBench) { b.alter(calm) }},
		{"2-writing", demo.Normal, func(b *islandBench) {
			b.alter(func(s *desk.Snapshot) {
				calm(s)
				p := *s.Pulse
				p.Writing = []desk.Peer{p.Replied[0].Peer}
				s.Pulse = &p
			})
		}},
		{"3-replied", demo.Normal, func(b *islandBench) {
			b.alter(calm)
			b.x.told.Set(repliedTo{name: b.m.snap.Peek().Pulse.Replied[0].Name, n: 1})
		}},
		{"3-several", demo.Normal, func(b *islandBench) { b.alter(calm); b.x.told.Set(repliedTo{n: 3}) }},
		{"4-more", demo.Normal, func(b *islandBench) {
			b.alter(func(s *desk.Snapshot) { w := s.Waiting; calm(s); s.Waiting = w })
			b.x.more.Set(true)
		}},
		{"4-chats", demo.Normal, func(b *islandBench) {
			b.alter(func(s *desk.Snapshot) { w := s.Waiting; calm(s); s.Waiting = w })
		}},
		{"5-awaits", demo.Normal, func(b *islandBench) {
			b.alter(func(s *desk.Snapshot) {
				h := s.Blocked[0]
				calm(s)
				s.Awaits = []desk.Halted{h}
			})
		}},
		{"6-paused", demo.Paused, func(b *islandBench) { b.alter(calm) }},
		{"7-down", demo.Normal, func(b *islandBench) { b.alter(calm); b.m.fault.Set(desk.Silent); b.m.phase.Set(failed) }},
	}
	for _, lang := range []string{"zh-Hans", "en"} {
		for kind, set := range map[string]Setting{"notch": {Notch: [2]float32{200, 38}}, "plain": {Bar: 26}} {
			for _, dark := range []bool{false, true} {
				// Marks one below the other, cards two in a row.
				var marks, cards []image.Image
				for _, st := range states {
					b := openIsland(t, st.scene, lang)
					b.x.Where = func() Setting { return set }
					b.x.place()
					b.tt.SetScale(2)
					b.tt.SetDark(dark)
					st.do(b)
					b.x.seen["awaits:s3"] = true
					b.x.over = false
					b.x.rest()
					b.tt.Advance(time.Second)
					marks = append(marks, onScreen(b.tt.Image(), set, dark, 80))
					b.tt.MoveTo(ui.Point{X: IslandWidth / 2, Y: 10})
					b.x.show(full)
					b.tt.Advance(time.Second)
					cards = append(cards, onScreen(b.tt.Image(), set, dark, 290))
				}
				name := lang + "-" + kind
				if dark {
					name += "-dark"
				}
				shoot(t, filepath.Join(dir, "calm-"+name+"-marks.png"), grid(marks, 1))
				shoot(t, filepath.Join(dir, "calm-"+name+"-cards.png"), grid(cards, 2))
			}
		}
	}
}

func grid(in []image.Image, across int) image.Image {
	w, h, gap := in[0].Bounds().Dx(), in[0].Bounds().Dy(), 16
	rows := (len(in) + across - 1) / across
	out := image.NewRGBA(image.Rect(0, 0, across*(w+gap)-gap, rows*(h+gap)-gap))
	draw.Draw(out, out.Bounds(), image.White, image.Point{}, draw.Src)
	for i, x := range in {
		at := image.Pt(i%across*(w+gap), i/across*(h+gap))
		draw.Draw(out, x.Bounds().Add(at), x, x.Bounds().Min, draw.Src)
	}
	return out
}
