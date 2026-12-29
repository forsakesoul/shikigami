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
		return m.T.Dates.Day(day)
	}
	return ""
}

// planned is the dates found in messages: what is kept, and what was called
// off. Nothing of it waits for the user. Once it is on, its switch is in the
// settings.
func (m *Model) planned() {
	t := m.T.Dates
	made := func() []desk.Plan { return m.dates().Made }
	gone := func() []desk.Plan { return m.dates().Gone }
	ui.Show(func() bool { return m.snap.Get().Dates != nil && !onPhone }, func() {
		section(t.Title, func() {
			setting(t.Switch, m.datesSub, func() {
				ui.Show(func() bool { return !m.dates().On }, m.datesSwitch)
			})
			ui.Show(func() bool {
				c := m.Calendar.Get()
				return (m.dates().On || len(m.dates().Write) > 0) && (c == "unasked" || c == "denied")
			}, func() {
				line()
				ui.DynamicOn(m.Calendar.Get, func(c string) {
					sub, do := t.AllowSub, t.Allow
					if c == "denied" {
						sub, do = t.DeniedSub, t.Settings
					}
					setting(t.AllowTitle, sub, func() { button(do, nil, primary, func() { m.AskCalendar() }) })
				})
			})
			ui.For(made, func(x desk.Plan) string { return fmt.Sprint(x) }, func(x desk.Plan) {
				line()
				m.kept(x, false)
			})
			ui.For(gone, func(x desk.Plan) string { return fmt.Sprint(x) }, func(x desk.Plan) {
				line()
				m.kept(x, true)
			})
		})
	})
}

func (m *Model) datesSub() string {
	if x := m.dates(); x.On && x.Trouble != "" {
		return m.ai(m.T.Dates.Because(x.Trouble))
	}
	return m.T.Dates.SwitchSub
}

func (m *Model) datesSwitch() {
	m.toggle(m.T.Dates.Switch, func() bool { return m.dates().On }, m.pair(desk.DatesOn, desk.DatesOff, desk.Lark))
}

func (m *Model) said(x desk.Plan) {
	where := x.Where
	if where == x.Who {
		where = ""
	}
	ui.Text("“"+x.Quote+"”").Style(small, s.MaxLines(2))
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
