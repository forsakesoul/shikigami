package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestIslandShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range words.Tags {
		for kind, set := range map[string]Setting{"notch": {Notch: [2]float32{220, 39}}, "plain": {Bar: 30}, "slim": {Slim: true}} {
			b := openIsland(t, demo.Normal, lang)
			b.x.Where = func(bool) Setting { return set }
			b.x.place()
			shot := func(name string) {
				b.tt.SetScale(2)
				b.tt.Advance(time.Second)
				f, err := os.Create(filepath.Join(dir, "island-"+lang+"-"+kind+"-"+name+".png"))
				if err != nil {
					t.Fatal(err)
				}
				defer f.Close()
				if err := png.Encode(f, b.tt.Image()); err != nil {
					t.Fatal(err)
				}
			}
			shot("peek")
			b.tt.MoveTo(ui.Point{X: IslandWidth / 2, Y: 10})
			b.x.show(full)
			shot("open")
			b.x.at.Set("ask:a6")
			shot("final")
			b.click(b.m.T.AgreeDots)
			shot("sure")
			b.x.sure.Set(nil)
			b.x.over = false
			b.x.rest()
			shot("mark")
		}
	}
}
