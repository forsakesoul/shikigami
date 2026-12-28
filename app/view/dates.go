package view

import (
	"fmt"
	"strings"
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

// planned is the dates found in messages: the switch, what is not clear, and
// what is kept.
func (m *Model) planned() {
	t := m.T.Dates
	asks := func() []desk.Plan { return m.dates().Asks }
	made := func() []desk.Plan { return m.dates().Made }
	ui.Show(func() bool { return m.snap.Get().Dates != nil && !onPhone }, func() {
		section(t.Title, func() {
			setting(t.Switch, func() string {
				if x := m.dates(); x.On && x.Trouble != "" {
					return t.Because(x.Trouble)
				}
				return t.SwitchSub
			}, func() {
				m.toggle(t.Switch, func() bool { return m.dates().On }, m.pair(desk.DatesOn, desk.DatesOff, desk.Lark))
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
			ui.For(asks, func(x desk.Plan) string { return fmt.Sprint(x) }, func(x desk.Plan) {
				line()
				m.unclear(x)
			})
			ui.For(made, func(x desk.Plan) string { return fmt.Sprint(x) }, func(x desk.Plan) {
				line()
				m.kept(x)
			})
		})
	})
}

func (m *Model) said(x desk.Plan) {
	where := x.Where
	if where == x.Who {
		where = ""
	}
	ui.Text("“"+x.Quote+"”").Style(small, s.MaxLines(2))
	ui.Text(func() string { return dotted(x.Who, where, m.ago(x.Said)()) }).Style(small, oneLine)
}

func (m *Model) unclear(x desk.Plan) {
	t := m.T.Dates
	typed := ui.NewSignal("")
	yes := func() {
		m.Do(desk.Action{Do: desk.DateYes, ID: x.ID, Name: x.Title, Text: strings.TrimSpace(typed.Peek())})
	}
	word, no := t.Yes, t.No
	switch {
	case x.Why == "cancelled":
		word, no = t.Remove, t.Keep
	case m.when(x.Old) != "":
		word, no = t.Move, t.Keep
	}
	open := x.Why != "cancelled" && m.when(x.When) == ""
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		glyph(icons.Clock, toneWait, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
			ui.Row().Style(s.Gap(8)).Children(func() {
				ui.Text(x.Title).Style(strong, oneLine)
				pill(t.Why[x.Why], toneWait)
			})
			old := m.when(x.Old)
			if old != "" {
				old = t.Now(old)
			}
			if at := dotted(m.when(x.When), old); at != "" {
				ui.Text(at).Style(normal)
			}
			m.said(x)
			if open {
				ui.TextInput(typed).Placeholder(t.Type).OnSubmit(func() {
					if strings.TrimSpace(typed.Peek()) != "" {
						yes()
					}
				}).Label(t.Type+" "+x.Title).Disabled(m.locked).Style(s.Width(220), s.Height(30), s.FontSize(12.5), s.Margin(6, 0, 0, 0))
				if x.Tried {
					ui.Text(t.Tried).Style(small, s.TextColor(amber))
				}
			}
		})
		ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			button(no, nil, plain, m.press(desk.DateNo, x.ID, x.Title)).Label(no + " " + x.Title).Disabled(m.locked)
			button(word, nil, primary, yes).Label(word + " " + x.Title).Disabled(func() bool { return m.locked.Get() || (open && strings.TrimSpace(typed.Get()) == "") })
		})
	})
}

func (m *Model) kept(x desk.Plan) {
	t := m.T.Dates
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		glyph(icons.Check, toneGood, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
			ui.Text(x.Title).Style(strong, oneLine)
			note := ""
			switch {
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
			button(t.Undo, nil, plain, m.press(desk.DateUndo, x.ID, x.Title)).Label(t.Undo + " " + x.Title).Disabled(m.locked)
		}
	})
}
