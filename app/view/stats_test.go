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

var asks = desk.Stats{State: desk.StatsAsk, Counted: true, Next: "{letter}"}

// The card says it all, in every language, and both answers close it for good.
func TestCountCard(t *testing.T) {
	for _, tag := range words.Tags {
		for word, press := range map[string]func(w words.Stats) string{"off": func(w words.Stats) string { return w.No }, "ok": func(w words.Stats) string { return w.Yes }} {
			b, f := countedAs(t, pageHome, asks)
			b.speak(tag)
			w := b.m.T.Stats
			b.has(w.Title, w.Text, w.No, w.Yes)
			if len(f.told) > 0 {
				t.Errorf("%s: shown is not answered: %q", tag, f.told)
			}
			b.click(w.Look)
			b.has(w.Like, "{letter}")
			b.click(b.m.T.Update.Close)
			b.click(press(w))
			if b.tt.HasText(w.Title) || !slices.Equal(f.told, []string{word}) {
				t.Errorf("%s: %q, still there: %v", tag, f.told, b.tt.HasText(w.Title))
			}
			if x := b.foreign(tag); tag != "zh-Hans" && len(x) > 0 {
				t.Errorf("%s: in Chinese: %q", tag, x)
			}
		}
	}
}

// Whoever takes part already is told what is new, and that it is on.
func TestCountAgain(t *testing.T) {
	for _, tag := range words.Tags {
		x := desk.Stats{State: desk.StatsAsk, Again: true, Counted: true, At: time.Now(), Next: "{old}", Like: "{new}"}
		b, f := countedAs(t, pageHome, x)
		b.speak(tag)
		w := b.m.T.Stats
		b.has(w.NewTitle, w.New, w.No, w.Yes)
		if b.tt.HasText(w.Text) {
			t.Errorf("%s: asks as if for the first time", tag)
		}
		b.click(w.Look)
		b.has(w.Next(x.At), "{old}", w.Like, "{new}")
		b.click(b.m.T.Update.Close)
		b.click(w.Yes)
		if b.tt.HasText(w.NewTitle) || !slices.Equal(f.told, []string{"ok"}) {
			t.Errorf("%s: %q", tag, f.told)
		}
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
	b.has(w.Text, "{letter}")
	b.click(b.m.T.Update.Close)
	b.click(w.Setting)
	b.has(w.Off)
	if b.tt.HasText(w.What) {
		t.Error("shows a report while it is off")
	}
	b.click(w.Setting) // on again, and what that means
	b.has(w.Text, "{letter}", w.Waits(f.now.At))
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
