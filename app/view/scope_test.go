package view

import (
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/pair"
	"github.com/leeguooooo/shikigami/app/words"
)

// A paired Mac gets to do everything with one click under the text that says so.
func TestLetEverything(t *testing.T) {
	for _, tag := range words.Tags {
		b, _ := several(t, demo.Normal, tag, demo.Normal)
		w, p := b.m.T.Macs, b.m.Phones.(*phones)
		b.tt = ui.NewTester(b.m.Main, 1080, 2600) // all of it without scrolling
		b.click(b.m.T.Settings)
		b.has(w.AllOff)
		b.click(w.AllLet + " Studio")
		b.has(w.AllSub)
		if dir := os.Getenv("SHIKIGAMI_MACS_SHOTS"); dir != "" {
			shoot(t, dir+"/let-"+tag+".png", b.tt.Image())
		}
		b.click(b.m.T.Cancel)
		if p.Status().Phones[1].All() {
			t.Fatal("let in by closing the window")
		}
		p.stranger = true
		b.click(w.AllLet + " Studio")
		b.click(b.m.T.Allow)
		b.settle()
		if p.Status().Phones[1].All() {
			t.Fatal("let in without proof")
		}
		p.stranger = false
		b.click(w.AllLet + " Studio")
		b.click(b.m.T.Allow)
		if !p.Status().Phones[1].All() || b.tt.HasText(w.AllSub) {
			t.Fatalf("%+v", p.Status())
		}
		if f := b.foreign(tag); tag != "zh-Hans" && len(f) > 0 {
			t.Errorf("in Chinese: %q", f)
		}
		b.click(w.AllBack + " Studio")
		if p.Status().Phones[1].All() {
			t.Fatal("not taken back")
		}
		// It asks from over there.
		x := p.Status()
		x.Wants = "ka"
		p.set(x)
		b.settle()
		b.has(w.AllAsk("again a"))
		b.click(b.m.T.Cancel)
		b.settle()
		if p.Status().Wants != "" || p.Status().Phones[1].All() {
			t.Errorf("%+v", p.Status())
		}
	}
}

// From the other side it can be asked for, unless that app is too old.
func TestAskForEverything(t *testing.T) {
	b, x := several(t, demo.Normal, "en", demo.Normal)
	b.m.see("a")
	b.m.fars["a"].m.Go(pageSettings)
	b.settle()
	if b.tt.HasText(b.m.T.Macs.More) {
		t.Error("asks an old app")
	}
	may := func(scope int) {
		_ = x.edit(func() { x.list[0].Scope, x.list[0].Most = scope, pair.Everything })
		b.settle()
	}
	may(0)
	b.click(b.m.T.Macs.More)
	b.settle()
	if len(x.more) != 1 || x.more[0] != "a" {
		t.Errorf("%q", x.more)
	}
	may(pair.Everything)
	if b.tt.HasText(b.m.T.Macs.More) {
		t.Error("asks for what it has")
	}
}
