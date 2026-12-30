package view

import (
	"slices"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The settings read what macOS allows when they open, and show only what is used.
func TestPermits(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Permits
	looked, asked := 0, []string{}
	b.m.LookPermits = func() { looked++ }
	b.m.Allow = func(what string) { asked = append(asked, what) }
	b.m.Go(pageSettings)
	b.settle()
	if looked != 1 || b.tt.HasText(w.About[Notices]) {
		t.Fatalf("looked %d times, or shows what is not known", looked)
	}
	b.alter(func(s *desk.Snapshot) {
		n, d := *s.Notify, *s.Dates
		n.Decide, n.Fault, n.FYI = desk.Banner, desk.Banner, desk.List
		d.On, d.Place, d.Write, d.Move = true, "far", nil, nil
		s.Notify, s.Dates = &n, &d
	})
	b.m.Permitted(map[string]string{Notices: "granted", Calendar: "unasked", Reminders: "unasked", Terminals: "denied"})
	b.settle()
	b.has(w.Title, w.About[Notices], w.About[Reminders], w.About[Terminals], w.State["granted"], w.State["unasked"], w.State["denied"])
	if b.tt.HasText(w.About[Calendar]) {
		t.Error("the calendar, where meetings go to Lark")
	}
	b.click(w.Names[Reminders] + " " + w.State["unasked"])
	b.click(w.Names[Terminals] + " " + w.State["denied"])
	if !slices.Equal(asked, []string{Reminders, Terminals}) {
		t.Error(asked)
	}
	b.m.Permitted(map[string]string{Notices: "granted", Terminals: "idle"})
	b.settle()
	if b.tt.HasText(w.Names[Terminals]) {
		t.Error("the terminals while none runs")
	}
	b.m.Go(pageHome)
	b.settle()
	b.m.Permitted(map[string]string{Notices: "granted"}) // an answer that came late
	if b.m.Permits.Peek() != nil {
		t.Error("kept after the settings closed")
	}
}

func TestPermitWords(t *testing.T) {
	for _, tag := range words.Tags {
		w := words.For(tag).Permits
		for _, what := range []string{Notices, Calendar, Reminders, Terminals} {
			if w.Names[what] == "" || w.About[what] == "" {
				t.Error(tag, what)
			}
		}
		if len(w.State) != 3 || w.Title == "" {
			t.Error(tag, w)
		}
	}
}
