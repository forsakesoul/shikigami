package view

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestDraftShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	b := open(t, demo.Normal, pageDates)
	show := func(name, page string, dark bool, do func()) {
		b.m.Go(page)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1180, 860)
		b.tt.SetDark(dark)
		b.settle()
		do()
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, name+".png"), b.tt.Image())
	}
	w := b.m.T.Draft
	write := func(text string) func() {
		return func() {
			b.click(w.New)
			b.tt.Type(text)
			b.settle()
			b.tt.Advance(time.Second)
		}
	}
	show("new-sure", pageDates, false, write("明天下午三点和小满过方案"))
	show("new-half", pageDates, false, write("明天三点和小满过方案"))
	show("new-none", pageDates, true, write("和小满过方案"))
	show("new-slot", pageDates, false, func() {
		at := ui.Point{X: 720, Y: 660}
		b.tt.MoveTo(at)
		b.tt.ClickAt(at)
		b.settle()
		b.tt.Type("和小满过方案")
	})
	show("new-assist", pageAssist, false, func() {
		b.m.tell("明天下午三点和小满过方案")
		b.settle()
		b.m.tell("明天三点交周报")
	})
}
