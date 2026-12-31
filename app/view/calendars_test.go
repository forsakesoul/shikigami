package view

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The card of somebody has their day, with a title only where they show it.
func TestTheirDay(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.m.openCard = "p4"
	b.m.Go(pagePeople)
	b.settle()
	b.click(b.m.T.Calendars.Today)
	b.settle() // the card asks once it is drawn
	b.has("11:00–12:00  新版首页评审", "16:30–18:00  "+b.m.T.Calendars.Taken)
}

func TestCalendarsShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		dark             bool
	}{{"card-ja", "ja", pagePeople, false}, {"card-zh", "zh-Hans", pagePeople, false}} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.Go(x.page)
		b.settle()
		b.m.openCard = "p4" // the next window takes it
		b.tt = ui.NewTester(b.m.Main, 1080, 860)
		b.tt.SetDark(x.dark)
		b.settle()
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, "calendars-"+x.name+".png"), b.tt.Image())
	}
}
