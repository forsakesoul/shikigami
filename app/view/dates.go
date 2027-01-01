package view

import (
	"fmt"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func (m *Model) dates() desk.Dates {
	if d := m.snap.Get().Dates; d != nil {
		return *d
	}
	return desk.Dates{}
}

// when is a moment or a day in words, or nothing.
func (m *Model) when(w desk.When) string {
	if !w.At.IsZero() {
		at := w.At.Local()
		return m.T.Dates.Day(at) + " " + at.Format("15:04")
	}
	if day, err := time.Parse(time.DateOnly, w.Day); err == nil {
		text := m.T.Dates.Day(day)
		if to, err := time.Parse(time.DateOnly, w.To); err == nil && to.After(day) {
			text += " – " + m.T.Dates.Day(to)
		}
		return text
	}
	return ""
}

// planned is the page of what has a time: the days with the user's own
// calendar and what Shikigami asks whom, and below them leaves and the dates
// found in messages.
func (m *Model) planned() {
	t := m.T.Dates
	m.agendaBar(func() {
		ui.Show(func() bool { return m.snap.Get().Dates != nil && (m.datesOpen.Get() || !m.datesNeed()) }, func() {
			iconButton(icons.Settings, dotted(t.Title, m.T.Settings), func() { m.datesOpen.Set(!m.datesOpen.Peek()) })
		})
	})
	ui.ScrollView().TrackScroll(m.scrolled("page")).Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.MaxWidth(agendaWide), s.AlignSelf(s.Center), s.Padding(4, 24, 40, 24), s.Gap(28)).Children(func() {
			ui.Show(func() bool { return m.snap.Get().Dates != nil && m.datesOpen.Get() }, m.datesSet)
			ui.Column().Style(s.Gap(10), s.NoShrink(true)).Children(m.agendaCard)
			m.follows(m.T.Agenda.Else, m.elsewhere)
			ui.Show(func() bool { return m.snap.Get().Dates != nil && !m.datesOpen.Get() && m.datesNeed() }, m.datesSet)
			ui.Show(func() bool { return m.snap.Get().Dates != nil }, m.found)
			ui.Show(func() bool { return m.snap.Get().Absent != nil }, m.onLeaves)
		})
	})
}

// datesNeed tells that the settings have something for the user to do or to
// know, so they show without a click.
func (m *Model) datesNeed() bool {
	x, c := m.dates(), m.Calendar.Get()
	return !x.On || x.Trouble != "" || x.Stuck != "" || m.uses(Calendar) && (c == "unasked" || c == "denied")
}

// datesSet is the switch, where the dates go, and the permission for that.
func (m *Model) datesSet() {
	t := m.T.Dates
	at := m.dates
	ui.Column().Style(card).Children(func() {
		setting(t.Switch, m.datesSub, m.datesSwitch)
		ui.Show(func() bool { return at().Reach && (at().On || at().Place == "far") }, func() {
			line()
			setting(t.Place, m.placeSub, func() {
				ui.DynamicOn(func() string { return at().Stuck }, func(why string) {
					var then func()
					if why == "scope" { // it had to go elsewhere
						then = func() { m.Do(desk.Action{Do: desk.DatePlace, Text: "far"}) }
					}
					m.larkButton(why, writeCalendar, then)
				})
				m.options(t.Place, func() int { return map[bool]int{true: 1}[at().Place == "mac"] }, func(i int) {
					m.Do(desk.Action{Do: desk.DatePlace, Text: []string{"far", "mac"}[i]})
				}, t.Far, t.Mac)
			})
		})
		if m.MacEvents != nil {
			line()
			m.macSwitch()
		}
		ui.Show(func() bool {
			c := m.Calendar.Get()
			return m.uses(Calendar) && (c == "unasked" || c == "denied")
		}, func() {
			line()
			ui.DynamicOn(m.Calendar.Get, func(c string) {
				sub := t.AllowSub
				if m.dates().Place == "far" {
					sub = t.AllowFar
				}
				if c == "denied" {
					sub = t.DeniedSub
				}
				setting(t.AllowTitle, sub, func() { m.allowButton(c, primary, func() { m.AskCalendar() }) })
			})
		})
	})
}

// found is what was found in messages.
func (m *Model) found() {
	t := m.T.Dates
	at := m.dates
	ui.Show(func() bool { return len(at().Clash) > 0 }, func() {
		section(t.Clashes, func() {
			rows(func() []desk.Clash { return at().Clash }, m.clash)
		})
	})
	ui.Show(func() bool { return len(at().Made)+len(at().Gone) > 0 }, func() {
		section(t.Recent, func() {
			type row struct {
				desk.Plan
				gone bool
			}
			rows(func() (all []row) {
				for _, x := range at().Made {
					all = append(all, row{x, false})
				}
				for _, x := range at().Gone {
					all = append(all, row{x, true})
				}
				return all
			}, func(x row) { m.kept(x.Plan, x.gone) })
		})
	})
}

// rows is a list with a hairline between two.
func rows[T any](list func() []T, row func(T)) {
	key := func(x T) string { return fmt.Sprint(x) }
	ui.For(list, key, func(x T) {
		between(func() bool { l := list(); return len(l) == 0 || key(l[0]) == key(x) })
		row(x)
	})
}

// placeSub is what goes where, or why it does not go there now.
func (m *Model) placeSub() string {
	t, x := m.T.Dates, m.dates()
	if s := t.Stuck[x.Stuck]; s != "" {
		return s
	}
	if x.Place == "mac" {
		return t.MacSub
	}
	return t.FarSub
}

func (m *Model) clash(x desk.Clash) {
	t := m.T.Dates
	ui.Row().Style(row).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(t.ClashAt(m.when(x.When))).Style(strong)
			ui.Text(t.ClashSub(x.Title, x.Other, x.Minutes)).Style(small)
		})
		pill(t.YoursToMove, toneWait)
		button(t.Noted, nil, bare, m.press(desk.DateNoted, x.ID, x.Title)).Label(t.Noted + " " + x.Title).Disabled(m.locked)
	})
}

func (m *Model) datesSub() string {
	if x := m.dates(); x.On && x.Trouble != "" {
		return m.ai(m.T.Dates.Because(x.Trouble))
	}
	if x := m.dates(); x.On && len(x.Reads) > 0 {
		return m.T.Dates.Reads(x.Reads)
	}
	return m.T.Dates.SwitchSub
}

func (m *Model) datesSwitch() {
	m.toggle(m.T.Dates.Switch, func() bool { return m.dates().On }, m.pair(desk.DatesOn, desk.DatesOff, desk.Lark))
}

func (m *Model) said(x desk.Plan) {
	where := x.Where
	if m.narrow() { // a phone gets who it is with, not the words and the chat it was found in
		where, x.Quote = "", ""
	}
	if where == x.Who {
		where = ""
	}
	if x.Quote != "" { // of somebody's leave nothing is quoted
		ui.Text("“"+x.Quote+"”").Style(small, s.MaxLines(2))
	}
	ui.Text(func() string { return dotted(x.Who, where, m.ago(x.Said)()) }).Style(small, oneLine)
}

func (m *Model) kept(x desk.Plan, gone bool) {
	t := m.T.Dates
	undo := t.Undo
	if gone {
		undo = t.Back
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		if gone {
			glyph(icons.X, toneQuiet, 32)
		} else {
			glyph(icons.Check, toneGood, 32)
		}
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
			ui.Text(x.Title).Style(strong, oneLine)
			note := ""
			switch {
			case gone:
				note = t.Gone
			case x.Yours:
				note = t.Yours
			case x.Invited:
				note = t.Invited
			case x.Waiting:
				note = t.Waiting
			case x.Moved:
				note = t.Moved
			}
			ui.Text(dotted(m.when(x.When), note)).Style(normal)
			m.said(x)
		})
		if !x.Yours {
			button(undo, nil, plain, m.press(desk.DateUndo, x.ID, x.Title)).Label(undo + " " + x.Title).Disabled(m.locked)
		}
	})
}
