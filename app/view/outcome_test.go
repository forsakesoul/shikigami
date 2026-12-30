package view

import (
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestOutcomeOfARunShowsWhereItWasAgreedTo(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400)
	x := b.m.snap.Peek()
	waits := b.m.Glance().Asks
	for _, state := range []string{"starting", "accepted", "completed", "failed", "unknown"} {
		x.Asks, x.Blocked = nil, nil
		x.Runs = []desk.PluginRun{{ID: "7c1d20aa", Plugin: "crew", Title: "Fix it", State: state, At: x.Checked}}
		b.m.snap.Set(x)
		b.settle()
		if b.m.T.Runs[state] == "" {
			t.Fatal("no words for", state)
		}
		b.has("crew · Fix it", b.m.T.Runs[state], b.m.T.NothingWaits)
	}
	if n := b.m.Glance().Asks; waits == 0 || n != 0 {
		t.Fatalf("a run counts as waiting: %d, %d", waits, n)
	}
}

func TestOutcomeShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 1000)
		b.tt.SetDark(lang == "en")
		b.settle()
		shoot(t, dir+"/outcome-"+lang+".png", b.tt.Image())
	}
}
