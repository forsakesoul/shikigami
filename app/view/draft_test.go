package view

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// A sentence is shown as it was understood, and kept only with a click.
func TestDraft(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w, had := b.m.T.Draft, len(b.m.dates().Made)
	b.click(w.New)
	b.tt.Type("和小满过方案")
	b.settle()
	b.has(w.Doubts["time"])
	b.click(w.Save)
	if len(b.m.dates().Made) != had {
		t.Fatal("kept without a time")
	}
	b.click(b.m.T.Cancel)
	b.click(w.New)
	b.tt.Type("明天三点和小满过方案")
	b.settle()
	b.click(w.Turn("03:00"))
	b.has(w.Turn("15:00"), w.Into["far"])
	b.click(w.Turn("15:00"))
	b.click(w.Save)
	made := b.m.dates().Made
	if len(made) != had+1 || made[had].Title != "和小满过方案" || made[had].At.Local().Hour() != 15 {
		t.Fatalf("%+v", made)
	}
}

// What else is there at that time is said, from the calendars of this Mac too, and stops nothing.
func TestDraftOverlap(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.holds("granted")
	b.m.MacShown.Set(true)
	at := time.Now().AddDate(0, 0, 1)
	b.m.MacEvents = func(context.Context, time.Time, time.Time) ([]desk.Event, error) {
		return []desk.Event{{Title: "牙医", From: at, To: at.Add(time.Hour)}, {Title: "爸妈来住", Day: at.Format(time.DateOnly)}}, nil
	}
	w := b.m.T.Draft
	b.click(w.New)
	b.tt.Type("明天下午三点和小满过方案")
	b.settle()
	b.has(w.Overlaps(w.Quote("牙医")))
	b.click(w.Save)
	if made := b.m.dates().Made; made[len(made)-1].Title != "和小满过方案" {
		t.Fatalf("%+v", made)
	}
}

// The same card stands in the conversation, on the Mac and on a phone.
func TestDraftAssistant(t *testing.T) {
	b := open(t, demo.Normal, pageAssist)
	had := len(b.m.dates().Made)
	b.tells("明天三点交周报")
	if len(b.m.dates().Made) != had {
		t.Fatal("kept at once")
	}
	b.click(b.m.T.Draft.Save)
	b.has(b.m.T.Draft.Saved)
	if len(b.m.dates().Made) != had+1 {
		t.Fatal("not kept")
	}
}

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
	show("new-overlap", pageDates, false, func() {
		at := time.Now().AddDate(0, 0, 1)
		b.m.MacEvents, b.m.MacAccess = func(context.Context, time.Time, time.Time) ([]desk.Event, error) {
			return []desk.Event{{Title: "牙医", From: at, To: at}}, nil
		}, ui.NewSignal("granted")
		b.m.MacShown.Set(true)
		write("明天下午三点和小满过方案")()
	})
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
