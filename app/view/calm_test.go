package view

import (
	"image/png"
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// Questions without hurry do not count as waiting. Several are answered with
// one click, and an empty one stays.
func TestCalm(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400)
	b.settle()
	w := b.m.T.Calm
	b.has(w.Title, "周报以后要不要把跳过的测试也列上？")
	if n := b.m.Glance().Asks - len(b.m.snap.Peek().Blocked); n != 3 {
		t.Fatalf("%d count as waiting", n)
	}
	b.click(w.Send(0)) // nothing written: nothing happens
	calm := func() (n int) {
		for _, a := range b.m.snap.Peek().Asks {
			if a.Calm {
				n++
			}
		}
		return n
	}
	if calm() != 2 {
		t.Fatal("answered with nothing")
	}
	b.m.answer("a4").Set("蓝色")
	b.settle()
	b.has(w.Send(1))
	b.m.page.Set(pageSettings) // what was written stays
	b.settle()
	b.m.page.Set(pageHome)
	b.settle()
	b.click(w.Send(1))
	b.settle()
	if calm() != 1 {
		t.Fatalf("%d left", calm())
	}
	b.m.answer("a5").Set("  ")
	b.settle()
	if got := b.m.answer("a5").Peek(); got != "  " || calm() != 1 {
		t.Fatal(got)
	}
	b.alter(func(s *desk.Snapshot) { s.Asks = nil })
	if b.tt.HasText(w.Title) {
		t.Error("shown without a question")
	}
}

func TestCalmShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		w, h       float32
		dark       bool
	}{{"calm", "zh-Hans", 1080, 1000, false}, {"calm-dark", "zh-Hans", 1080, 1000, true}, {"calm-es", "es", 860, 1000, false}} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, x.w, x.h)
		b.tt.SetDark(x.dark)
		b.settle()
		b.m.answer("a4").Set(map[string]string{"zh-Hans": "蓝色那张", "es": "La azul"}[x.lang])
		b.settle()
		f, err := os.Create(dir + "/" + x.name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
