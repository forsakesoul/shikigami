package view

import (
	"fmt"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// midnightOf is the day of a moment, here.
func midnightOf(t time.Time) time.Time {
	y, m, d := t.Local().Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.Local)
}

// followed is what is to be asked still, or what was asked, the earliest first.
func (m *Model) followed(over bool, which func(desk.Follow) bool) []desk.Follow {
	l := slices.DeleteFunc(slices.Clone(m.snap.Get().Follow), func(f desk.Follow) bool { return (f.State == "done") != over || !which(f) })
	slices.SortStableFunc(l, func(a, b desk.Follow) int { return a.Due.Compare(b.Due) })
	return l
}

// follows is a list of whom Shikigami asks what and when, day by day, and what
// came of it.
func (m *Model) follows(title string, which func(desk.Follow) bool) {
	t := m.T.Follow
	// What is late, or still waits for an answer, stands under today.
	day := func(f desk.Follow) time.Time {
		if d, today := midnightOf(f.Due), midnightOf(m.now.Get()); d.After(today) {
			return d
		} else {
			return today
		}
	}
	days := func() (out []time.Time) {
		for _, f := range m.followed(false, which) {
			if d := day(f); !slices.Contains(out, d) {
				out = append(out, d)
			}
		}
		return out
	}
	name := func(d time.Time) string {
		switch today := midnightOf(m.now.Get()); {
		case d.Equal(today):
			return t.Today
		case d.Equal(today.AddDate(0, 0, 1)):
			return t.Tomorrow
		}
		return m.T.Dates.Day(d)
	}
	key := func(f desk.Follow) string { f.Times = nil; return fmt.Sprint(f) }
	list := func(title func() string, of func() []desk.Follow) {
		ui.Box().Style(s.Padding(10, 16, 2, 16)).Children(func() { caption(title) })
		ui.For(of, key, func(f desk.Follow) {
			between(func() bool { l := of(); return len(l) == 0 || key(l[0]) == key(f) })
			m.askRow(f)
		})
	}
	some := func() bool { return len(m.followed(false, which))+len(m.followed(true, which)) > 0 }
	ui.Show(some, func() {
		section(title, func() {
			ui.For(days, func(d time.Time) string { return d.Format(time.DateOnly) }, func(d time.Time) {
				between(func() bool { l := days(); return len(l) == 0 || l[0].Equal(d) })
				list(func() string { return name(d) }, func() []desk.Follow {
					return slices.DeleteFunc(m.followed(false, which), func(f desk.Follow) bool { return !day(f).Equal(d) })
				})
			})
			ui.Show(func() bool { return len(m.followed(true, which)) > 0 }, func() {
				between(func() bool { return len(m.followed(false, which)) == 0 })
				list(func() string { return t.Ended }, func() []desk.Follow { return m.followed(true, which) })
			})
		})
	})
}

// followNote is where one stands, and how it ended.
func (m *Model) followNote(f desk.Follow) string {
	t := m.T.Follow
	when := func(at time.Time) string { return m.when(desk.When{At: at}) }
	if f.State == "done" {
		return dotted(f.Result, f.Why)
	}
	note := t.States[f.State]
	switch {
	case f.Halted:
		note = t.Halted
	case f.State == "waiting" && !f.Then.IsZero():
		note = dotted(note, t.Then(when(f.Then)))
	case !f.Before.IsZero():
		note = t.Before(when(f.Before))
	}
	if f.State == "set" {
		return dotted(note, m.night(f))
	}
	return note
}

// askRow is one of them, with the buttons to change it.
func (m *Model) askRow(f desk.Follow) {
	t := m.T.Follow
	over := f.State == "done"
	c := desk.Chat{ID: f.Chat, App: f.App, Name: f.Name, Scope: f.Scope, Who: f.Who}
	writing := ui.NewSignal(false)
	at := func() string {
		if d := f.Due.Local(); midnightOf(d).Before(midnightOf(m.now.Get())) {
			return m.when(desk.When{At: d})
		}
		return f.Due.Local().Format("15:04")
	}
	buttons := func() {
		if over {
			return
		}
		if f.State == "ask" {
			button(t.See, nil, plain, func() { m.Go(pageHome) }).Label(t.See + " " + f.Name)
		}
		button(t.Move, icons.Clock, plain, func() {}).Label(t.Move + " " + f.Name).Disabled(m.locked).PopoverMenuButton(func(menu *ui.Menu) { m.otherTimes(menu, f, func() { writing.Set(true) }) })
		button(t.Cancel, nil, bare, m.press(desk.FollowCancel, f.ID, f.Name)).Label(t.Cancel + " " + f.Name).Disabled(m.locked)
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		if over {
			glyph(icons.Check, toneQuiet, 32)
		} else {
			m.likeness(c, 32)
		}
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(func() string { return at() + "  " + f.Name }).Style(strong, digits, oneLine)
			ui.Text(f.What).Style(normal, s.MaxLines(2))
			// Where they live may be read later than this.
			note := func() string { return m.followNote(f) }
			ui.Show(func() bool { return note() != "" }, func() {
				ink := gray
				if f.State == "ask" || f.Halted {
					ink = amber
				}
				ui.Text(note).Style(small, s.TextColor(ink), s.MaxLines(3))
			})
			from := ""
			if f.From != "" {
				from = t.From(f.From)
			}
			ui.Text(dotted(m.T.Kind(f.App, f.Scope), f.Every, from)).Style(small, oneLine)
			ui.Show(writing.Get, func() { m.writeTime(f, func() { writing.Set(false) }) })
		})
		iconButton(icons.ExternalLink, m.T.OpenChat[f.App]+" "+f.Name, m.about(c, desk.OpenChat))
		buttons()
	})
}

// otherTimes are what the service offers, and the user's own words.
func (m *Model) otherTimes(menu *ui.Menu, f desk.Follow, write func()) {
	t := m.T.Follow
	for _, x := range f.Times {
		label := x
		if at, err := time.ParseInLocation("2006-01-02 15:04", x, time.Local); err == nil {
			label = m.when(desk.When{At: at})
		}
		menu.Item(label).OnClick(func() { m.moveTo(f, x) })
	}
	menu.Item(t.Other).OnClick(write)
	if f.CanSkip {
		menu.Separator()
		menu.Item(t.Skip).OnClick(m.press(desk.FollowSkip, f.ID, f.Name))
	}
}

// writeTime takes a time in words. When it is not understood, the service says
// what is missing and the words stay.
func (m *Model) writeTime(f desk.Follow, shut func()) {
	t, v := m.T.Follow, ui.NewSignal("")
	send := func() {
		if x := strings.TrimSpace(v.Peek()); x != "" {
			m.moveTo(f, x)
		}
	}
	ui.Row().Style(s.Gap(6), s.Margin(6, 0, 0, 0), s.Align(s.Center)).Children(func() {
		ui.TextInput(v).OnSubmit(send).Placeholder(t.Write).Label(t.Move+": "+f.Name).Disabled(m.locked).Style(s.Grow(1), s.MinWidth(0), s.MaxWidth(300), s.Height(30)).Focus()
		iconButton(icons.Check, m.T.Memory.Save, send).Disabled(m.locked)
		iconButton(icons.X, m.T.Cancel, shut)
	})
}
