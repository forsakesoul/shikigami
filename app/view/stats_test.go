package view

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// fakeCount is shikigami's side of it.
type fakeCount struct {
	now  desk.Stats
	told []string
	err  error
}

func (f *fakeCount) say(word string) (desk.Stats, error) {
	if word != "" {
		f.told = append(f.told, word)
	}
	if f.err != nil {
		return desk.Stats{}, f.err
	}
	switch word {
	case "off":
		f.now = desk.Stats{State: desk.StatsOff, Counted: true}
	case "ok", "on":
		f.now.State, f.now.At, f.now.Next = desk.StatsWaits, time.Now().Add(24*time.Hour), "{letter}"
	}
	return f.now, nil
}

func countedAs(t *testing.T, page string, x desk.Stats) (*bench, *fakeCount) {
	b, f := open(t, demo.Normal, page), &fakeCount{now: x}
	b.m.Counter = f.say
	b.m.ReadStats()
	b.settle()
	return b, f
}

var asks = desk.Stats{State: desk.StatsAsk, Pop: true, Counted: true, Next: "{letter}"}

// The window comes once by itself, says it all in every language, and both
// answers close it and the card for good.
func TestCountWindow(t *testing.T) {
	for _, tag := range words.Tags {
		for word, press := range map[string]func(w words.Stats) string{"off": func(w words.Stats) string { return w.No }, "ok": func(w words.Stats) string { return w.Yes }} {
			b, f := countedAs(t, pageMemory, asks)
			b.speak(tag)
			w := b.m.T.Stats
			b.has(w.Title, w.Why, w.Free, w.Rules+b.m.T.Space+w.Change, w.No, w.Yes)
			for _, p := range w.Points {
				b.has(p.Title, p.Text)
			}
			b.click(w.All)
			b.has(w.Items...)
			if len(f.told) > 0 {
				t.Errorf("%s: shown is not answered: %q", tag, f.told)
			}
			b.click(w.Look)
			b.has("{letter}")
			b.click(w.Hide)
			b.click(w.Fold)
			b.click(press(w))
			if b.tt.HasText(w.Title) || !slices.Equal(f.told, []string{word}) {
				t.Errorf("%s: %q, still there: %v", tag, f.told, b.tt.HasText(w.Title))
			}
			b.m.page.Set(pageHome)
			b.settle()
			if b.tt.HasText(w.Title) {
				t.Errorf("%s: the card asks after %s", tag, word)
			}
			if x := b.foreign(tag); tag != "zh-Hans" && len(x) > 0 {
				t.Errorf("%s: in Chinese: %q", tag, x)
			}
		}
	}
}

// Closed is not answered. The card is left, and the window does not come again.
func TestCountClosed(t *testing.T) {
	b, f := countedAs(t, pageHome, asks)
	w := b.m.T.Stats
	b.has(w.Why, w.Short)
	b.click(b.m.T.Update.Close)
	b.m.ReadStats() // as an answer that was on its way, which still says Pop
	b.settle()
	if b.tt.HasText(w.Why) || !slices.Equal(f.told, []string{"shown"}) {
		t.Errorf("told %q", f.told)
	}
	b.has(w.Title, w.Short)
	b.click(w.Open)
	b.has(w.Why)
	b.click(w.Yes)
	if b.tt.HasText(w.Title) || f.told[len(f.told)-1] != "ok" {
		t.Errorf("told %q", f.told)
	}
	// One that was closed earlier.
	x := asks
	x.Pop = false
	b, _ = countedAs(t, pageHome, x)
	if b.tt.HasText(w.Why) {
		t.Error("comes again")
	}
	b.has(w.Short)
}

// On a new Mac it waits for the end of the first use.
func TestCountAfterFirstUse(t *testing.T) {
	b, f := open(t, demo.Fresh, pageHome), &fakeCount{now: asks}
	b.m.Counter = f.say
	w := b.m.T.Stats
	quiet := func(at string) {
		b.m.ReadStats()
		b.settle()
		if b.tt.HasText(w.Why) {
			t.Errorf("in the way of %s", at)
		}
	}
	quiet("the welcome")
	b.click(b.m.T.First.Start)
	b.settle()
	for _, at := range steps {
		b.m.step(at)()
		b.settle()
		quiet(at)
	}
	b.click(b.m.T.First.Open)
	b.settle()
	b.has(w.Why)
}

// Whoever takes part already is asked for what is new, and it is on meanwhile.
func TestCountAgain(t *testing.T) {
	for _, tag := range words.Tags {
		x := desk.Stats{State: desk.StatsAsk, Again: true, Pop: true, Counted: true, At: time.Now(), Next: "{old}", Like: "{new}"}
		b, f := countedAs(t, pageHome, x)
		b.speak(tag)
		w := b.m.T.Stats
		b.has(w.NewTitle, w.NewWhy, w.NewFree, w.NewRules+b.m.T.Space+w.Change, w.No, w.Yes, w.Points[0].Title)
		for _, p := range w.NewPoints {
			b.has(p.Title, p.Text)
		}
		b.click(w.NewAll)
		b.has(w.Items[len(w.Items)-words.NewItems:]...)
		if b.tt.HasText(w.Why) || b.tt.HasText(w.Items[0]) {
			t.Errorf("%s: asks as if for the first time", tag)
		}
		b.click(w.Look)
		b.has("{new}")
		b.click(w.Yes)
		if b.tt.HasText(w.NewTitle) || !slices.Equal(f.told, []string{"ok"}) {
			t.Errorf("%s: %q", tag, f.told)
		}
		x.Pop = false
		b, f = countedAs(t, pageSettings, x)
		b.speak(tag)
		b.has(w.Kept)
		b.click(w.Setting) // it was on
		b.has(w.Off)
		if !slices.Equal(f.told, []string{"off"}) {
			t.Errorf("%s: told %q", tag, f.told)
		}
		if x := b.foreign(tag); tag != "zh-Hans" && len(x) > 0 {
			t.Errorf("%s: in Chinese: %q", tag, x)
		}
	}
}

// Nothing is said of it where nothing is counted, or when it is not known.
func TestNoCard(t *testing.T) {
	for _, x := range []desk.Stats{{}, {State: desk.StatsAsk}, {State: desk.StatsOff, Counted: true}, {State: desk.StatsOn, Counted: true}, {State: desk.StatsBanned, By: "file", Counted: true}} {
		b, _ := countedAs(t, pageHome, x)
		if b.tt.HasText(b.m.T.Stats.Title) {
			t.Errorf("asks with %+v", x)
		}
	}
}

// No works while the service takes no orders, and says so when it did not work.
func TestCountRefused(t *testing.T) {
	b, f := countedAs(t, pageHome, asks)
	b.m.locked.Set(true)
	b.settle()
	f.err = errors.New("disk full")
	b.click(b.m.T.Stats.No)
	b.has(b.m.T.Stats.Title) // still there
	f.err = nil
	b.click(b.m.T.Stats.No)
	if b.tt.HasText(b.m.T.Stats.Title) || f.now.State != desk.StatsOff {
		t.Errorf("now %+v", f.now)
	}
}

func TestCountSetting(t *testing.T) {
	b, f := countedAs(t, pageSettings, desk.Stats{State: desk.StatsOn, Counted: true, At: time.Now(), Next: "{letter}"})
	w := b.m.T.Stats
	b.has(w.Setting, w.On)
	b.click(w.What)
	b.has(w.Rules, "{letter}")
	b.click(b.m.T.Update.Close)
	b.click(w.Setting)
	b.has(w.Off)
	if b.tt.HasText(w.What) {
		t.Error("shows a report while it is off")
	}
	b.click(w.Setting) // on again, and what that means
	b.has(w.Rules, "{letter}", w.Waits(f.now.At))
	if !slices.Equal(f.told, []string{"off", "on"}) {
		t.Errorf("told %q", f.told)
	}
	for by, says := range map[string]string{"admin": w.ByAdmin, "file": w.Banned, "environment": w.Banned} {
		b, f := countedAs(t, pageSettings, desk.Stats{State: desk.StatsBanned, By: by, Path: "/x/no-stats", Counted: true})
		b.has(says)
		_ = b.tt.Click(w.Setting)
		b.settle()
		if len(f.told) > 0 {
			t.Errorf("%s: the switch still works: %q", by, f.told)
		}
	}
}
