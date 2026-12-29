package view

import (
	"image/png"
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// SHOTS=dir draws them, to look at.
func TestBoardShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		w, h             int
		dark             bool
	}{
		{"board-home", "zh-Hans", pageHome, 1120, 1500, false}, {"board-dark", "zh-Hans", pageHome, 1120, 1500, true},
		{"board-es", "es", pageHome, 760, 1500, false},
	} {
		b := open(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), float32(x.h))
		b.tt.SetDark(x.dark)
		b.settle()
		b.tt.Advance(time.Second)
		f, err := os.Create(dir + "/" + x.name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
