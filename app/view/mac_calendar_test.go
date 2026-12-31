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
	"github.com/leeguooooo/shikigami/app/words"
)

// holds gives this Mac calendars with made-up entries.
func (b *bench) holds(access string) (asked, kept *int) {
	asked, kept = new(int), new(int)
	b.m.MacEvents = func(_ context.Context, from, to time.Time) (all []desk.Event, _ error) {
		at := func(day, hour, minute int) time.Time {
			return from.AddDate(0, 0, day).Add(time.Duration(hour)*time.Hour + time.Duration(minute)*time.Minute)
		}
		week := []desk.Event{
			{Title: "牙医", Where: "南门诊所", From: at(0, 17, 30), To: at(0, 18, 30)},
			{Title: "读书会", By: "沈遥", From: at(1, 19, 0), To: at(1, 20, 30)},
			{Title: "接孩子放学", From: at(2, 16, 0), To: at(2, 16, 30)},
			{Title: "健身", From: at(3, 7, 30), To: at(3, 8, 30)},
			{Title: "爸妈来住", Day: at(4, 0, 0).Format(time.DateOnly), Last: at(6, 0, 0).Format(time.DateOnly), From: at(4, 0, 0), To: at(7, 0, 0)},
		}
		for _, e := range week {
			if e.From.Before(to) {
				all = append(all, e)
			}
		}
		return all, nil
	}
	b.m.MacAccess.Set(access)
	b.m.AskMac = func() { *asked++ }
	b.m.KeepMac = func(bool) { *kept++ }
	return
}

// Nothing is read before the user wants it, and what is missing is said.
func TestMacCalendar(t *testing.T) {
	b := open(t, demo.NoLark, pageDates)
	reads := 0
	asked, kept := b.holds("unasked")
	read := b.m.MacEvents
	b.m.MacEvents = func(ctx context.Context, from, to time.Time) ([]desk.Event, error) {
		reads++
		return read(ctx, from, to)
	}
	b.m.Go(pageHome)
	b.settle()
	b.m.Go(pageDates)
	b.settle()
	w := b.m.T.Dates
	b.has(w.MacLacks["off"])
	b.click(w.MacShow)
	b.has(w.MacLacks["unasked"])
	if *asked != 1 || *kept != 1 || reads != 0 {
		t.Fatalf("asked %d, kept %d, read %d", *asked, *kept, reads)
	}
	b.m.MacAccess.Set("denied")
	b.settle()
	b.has(w.MacLacks["denied"])
	b.click(w.Settings)
	b.m.MacAccess.Set("granted")
	b.settle()
	if *asked != 2 || reads == 0 || b.tt.HasText(w.MacLacks["denied"]) {
		t.Fatalf("asked %d, read %d", *asked, reads)
	}
	if n := len(b.m.agenda.Peek().Got.Events); n != 5 {
		t.Fatalf("%d entries", n)
	}
	b.m.showMac(false)
	b.settle()
	if n := len(b.m.agenda.Peek().Got.Events); n != 0 {
		t.Fatalf("%d left", n)
	}
}

// The same meeting in Lark and in the calendar of this Mac stands there once.
func TestMacCalendarOnce(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.holds("granted")
	had := b.m.agenda.Peek()
	if len(had.Got.Events) == 0 {
		t.Fatal("nothing to compare")
	}
	first, n := b.m.daysNow()
	mine := had.Got.Events[0]
	b.m.MacEvents = func(context.Context, time.Time, time.Time) ([]desk.Event, error) {
		return []desk.Event{{Title: mine.Title + " ", From: mine.From, To: mine.To, Day: mine.Day, Last: mine.Last}, {Title: mine.Title, From: mine.From.Add(time.Hour), To: mine.To.Add(time.Hour)}}, nil
	}
	if got := b.m.withMac(had.Got, first, n); len(got.Events) != len(had.Got.Events)+1 {
		t.Fatalf("%d, had %d", len(got.Events), len(had.Got.Events))
	}
}

// A phone has no such calendar, and nothing speaks of it there.
func TestNoMacCalendar(t *testing.T) {
	b := open(t, demo.NoLark, pageDates)
	if b.tt.HasText(b.m.T.Dates.MacLacks["off"]) {
		t.Fatal("offered")
	}
}

func TestMacCalendarShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, access string
		scene              demo.Scene
		on, dark, set      bool
	}{
		{"mac-off", "zh-Hans", "unasked", demo.NoLark, false, false, false}, {"mac-denied", "zh-Hans", "denied", demo.NoLark, true, false, false}, {"mac-on", "zh-Hans", "granted", demo.NoLark, true, false, false},
		{"mac-lark", "zh-Hans", "granted", demo.Normal, true, true, true}, {"mac-denied-es", "es", "denied", demo.NoLark, true, false, false},
	} {
		b := open(t, x.scene, pageHome)
		b.holds(x.access)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.MacShown.Set(x.on)
		b.m.Go(pageDates)
		b.settle()
		if x.set {
			b.m.datesOpen.Set(true)
			b.settle()
		}
		b.tt = ui.NewTester(b.m.Main, 1180, 860)
		b.tt.SetDark(x.dark)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, x.name+".png"), b.tt.Image())
	}
}
