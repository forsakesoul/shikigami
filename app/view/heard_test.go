package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestHeard(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 2400)
	b.settle()
	w := b.m.T.Heard
	// In the graph beside who passes it on, and all of them in the list.
	b.has("老秦", w.Count(3))
	b.click(w.Count(3))
	b.has(w.Title, "秦姐", w.Reach("林知夏"))
	b.click("老秦")
	b.settleFor(80 * time.Millisecond)
	b.has(w.Only, w.OnlySub, w.By("林知夏"), "接口下周能好")
	// A promise is ticked off, and that taken back.
	b.click(w.Kept + " 给一份字段说明")
	if !b.m.heardOne("h1").Words[1].Done {
		t.Error("not done")
	}
	b.click(b.m.T.Undo)
	if b.m.heardOne("h1").Words[1].Done {
		t.Error("not taken back")
	}
	b.click(w.Same)
	b.click(w.Same + " 秦姐")
	if h := b.m.heardOne("h1"); len(h.Via) != 2 || len(b.m.web().Heard) != 2 {
		t.Errorf("%+v", h)
	}
	b.click(w.Reach("林知夏"))
	b.has(w.Through("林知夏"))
	b.click("老秦")
	b.click(w.Drop)
	if len(b.m.web().Heard) != 1 {
		t.Error("still there")
	}
}

// Somebody who turns out to have an account goes to their card.
func TestHeardIsKnown(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 2400)
	b.settle()
	w := b.m.T.Heard
	b.click("老秦")
	b.click(w.IsKnown)
	b.m.note(desk.Action{Do: desk.NoteHeard, ID: "h1", Tag: "is", Person: "p5"})
	b.settle()
	b.click("沈砚")
	b.has(w.Told, "接口下周能好", w.By("林知夏"))
	b.click(w.NotThem + " 老秦")
	if b.m.heardOne("h1").Is != "" {
		t.Error("still them")
	}
}

func TestHeardFrom(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 2400)
	b.settle()
	w := b.m.T.Heard
	b.click(b.m.T.Net.Sources)
	b.has(w.FromSub, w.LarkSub, w.WeChat, w.DatesSub)
	b.click(w.In("飞书"))
	if q := b.m.web().Quiet; len(q) != 1 || q[0] != "lark" {
		t.Error(q)
	}
}

func TestHeardShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS")
	}
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pagePeople)
		b.speak(tag)
		shot := func(name string) {
			f, err := os.Create(filepath.Join(dir, "heard-"+name+"-"+tag+".png"))
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			if err := png.Encode(f, b.tt.Image()); err != nil {
				t.Fatal(err)
			}
		}
		shot("graph")
		name := b.m.web().Heard[0].Name
		b.click(name)
		b.settleFor(80 * time.Millisecond)
		shot("card")
		b.click(b.m.T.Heard.Count(len(b.m.web().Heard)))
		shot("list")
		b.click(b.m.T.Net.Sources)
		shot("from")
	}
}
