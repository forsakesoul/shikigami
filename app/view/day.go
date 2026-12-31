package view

import (
	"cmp"
	"fmt"
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// dayList is one day for a narrow screen, on the first page: what the page of
// dates has, a line for each and more with a click. What is to be asked on
// other days is below it.
func (m *Model) dayList() {
	t := m.T.Agenda
	m.turnTo(func(c *calendar) { c.Day = true })
	ui.Watch(func() string { return fmt.Sprint(m.now.Get().Unix()/600, m.today(), m.agendaKey()) }, func(string, string) { m.readAgenda(nil) })
	turn := func(by int) func() {
		return func() {
			first, _ := m.daysNow()
			m.turnTo(func(c *calendar) { c.At = first.AddDate(0, 0, by) })
		}
	}
	isToday := func() bool { first, _ := m.span(); return first.Equal(midnightOf(m.now.Get())) }
	// Which line is open outlives a new look at the day.
	open := ui.NewSignal("")
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		ui.Row().Style(s.Gap(4), s.Padding(0, 4), s.Align(s.Center)).Children(func() {
			ui.Text(func() string {
				first, _ := m.span()
				if isToday() {
					return dotted(t.Today, m.T.Dates.Day(first))
				}
				return m.T.Dates.Day(first)
			}).Style(strong, digits, oneLine, s.Grow(1), s.MinWidth(0))
			ui.Show(func() bool { return !isToday() }, func() {
				button(t.Today, nil, plain, func() { m.turnTo(func(c *calendar) { c.At = time.Time{} }) })
			})
			iconButton(icons.ChevronLeft, t.Back, turn(-1))
			iconButton(icons.ChevronRight, t.On, turn(1))
		})
		ui.Column().Style(card).Children(func() {
			ui.DynamicOn(func() string {
				first, _ := m.span()
				begun, over := 0, 0
				now := hourOf(m.now.Get().Local())
				timed, _ := m.laid(first, 1, m.got())
				for _, p := range timed {
					if p.clock <= now {
						begun++
					}
					if p.to <= now {
						over++
					}
				}
				return fmt.Sprint(first, m.today(), m.agenda.Get().Of, m.got(), m.agendaKey(), begun, over)
			}, func(string) {
				ui.Untrack(func() bool { m.dayRows(open); return true })
			})
		})
	})
	m.otherDays(open)
}

func (m *Model) dayRows(open *ui.Signal[string]) {
	t := m.T.Agenda
	first, _ := m.span()
	x, known := m.got(), m.agenda.Peek().Of.Equal(first)
	timed, whole := m.laid(first, 1, x)
	slices.SortStableFunc(timed, func(a, b piece) int { return cmp.Compare(a.clock, b.clock) })
	begun := false
	gap := func() {
		if begun {
			line()
		}
		begun = true
	}
	missing := t.Missing(x.Unread)
	if why := t.Because(x.Why); why != "" {
		missing = append(missing, why)
	}
	for _, text := range missing {
		gap()
		ui.Text(text).Style(small, s.Padding(10, 16))
	}
	for _, b := range whole {
		gap()
		ui.Row().Style(s.Padding(10, 16), s.Gap(12), s.Align(s.Center)).Children(func() {
			ui.Text(t.AllDay).Style(small, s.Width(48), s.NoShrink(true))
			ui.Text(b.title).Style(normal, s.Grow(1), s.MinWidth(0), s.MaxLines(2))
		})
	}
	now, today := hourOf(m.now.Peek().Local()), first.Equal(midnightOf(m.now.Peek()))
	marked := !today || len(timed) == 0
	mark := func() {
		if marked {
			return
		}
		marked, begun = true, false
		ui.Row().Style(s.Padding(3, 16), s.Gap(12), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Text(func() string { return m.now.Get().Local().Format("15:04") }).Style(small, digits, s.Width(48), s.NoShrink(true), s.TextColor(red))
			ui.Box().Style(s.Grow(1), s.Height(2), s.Radius(1), s.Background(red))
		})
	}
	for _, p := range timed {
		if p.clock > now {
			mark()
		}
		gap()
		m.dayRow(p, today && p.to <= now, open)
	}
	mark()
	switch {
	case len(timed)+len(whole)+len(missing) > 0:
	case known:
		ui.Column().Style(s.Padding(14, 16), s.Gap(2)).Children(func() {
			ui.Text(t.Nothing).Style(small)
			ui.Text(t.OnMac).Style(small)
		})
	default:
		ui.Row().Style(s.Padding(14, 16)).Children(func() { ui.Spinner().Style(s.Width(16), s.Height(16)) })
	}
}

// otherDays are the questions of days that do not show. Those of today and
// before stay with today.
func (m *Model) otherDays(open *ui.Signal[string]) {
	list := func() []desk.Follow {
		first, _ := m.span()
		today := midnightOf(m.now.Get())
		return m.followed(false, func(f desk.Follow) bool {
			return m.elsewhere(f) && (first.Equal(today) || askedAt(f).After(today.AddDate(0, 0, 1)))
		})
	}
	ui.DynamicOn(func() string {
		out := ""
		for _, f := range list() {
			f.Times = nil
			out += fmt.Sprint(f)
		}
		return out
	}, func(string) {
		all := ui.Untrack(list)
		if len(all) == 0 {
			return
		}
		section(m.T.Agenda.Else, func() {
			for i, f := range all {
				if i > 0 {
					line()
				}
				p, at := pieceFor(f), askedAt(f)
				p.clock, p.title = hourOf(at), m.T.Agenda.Ask(f.Name)+m.T.Agenda.Colon+f.What
				if i == 0 || !midnightOf(at).Equal(midnightOf(askedAt(all[i-1]))) {
					ui.Box().Style(s.Padding(10, 16, 0, 16)).Children(func() { caption(m.T.Dates.Day(at)) })
				}
				m.dayRow(p, false, open)
			}
		})
	})
}

// dayRow is one thing of a day; pressed, it says more.
func (m *Model) dayRow(p piece, over bool, open *ui.Signal[string]) {
	from, until, sub, ink := clockOf(p.clock), "", func() string { return "" }, s.Color(gray)
	var more func()
	switch p.kind {
	case mine:
		until = p.event.To.Local().Format("15:04")
		by := ""
		if p.event.By != "" {
			by = m.T.Agenda.By(p.event.By)
		}
		sub = func() string { return dotted(p.event.Where, by) }
		more = func() { m.aboutEvent(p.event) }
	case agreed:
		sub = func() string { return p.plan.Who }
		more = func() { m.planMore(p.plan) }
	default:
		sub = func() string { return m.followNote(p.follow) }
		if p.kind == toNod {
			ink = amber
		}
		more = func() {
			ui.Text(m.T.Kind(p.follow.App, p.follow.Scope)).Style(small)
			m.followMore(p, func() { open.Set("") })
		}
	}
	key := from + " " + p.title
	ui.ButtonBase().Label(key).Style(s.Padding(10, 16), s.Gap(12), s.Align(s.Start), s.Width(s.Fill)).OnClick(func() {
		if open.Peek() == key {
			open.Set("")
		} else {
			open.Set(key)
		}
	}).Children(func() {
		ui.Column().Style(s.Width(48), s.NoShrink(true)).Children(func() {
			ui.Text(from).Style(strong, digits, s.When(over, s.TextColor(gray)))
			if until != "" {
				ui.Text(until).Style(small, digits)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(p.title).Style(strong, s.MaxLines(2), s.When(over, s.TextColor(gray)))
			ui.Show(func() bool { return sub() != "" }, func() {
				ui.Text(sub).Style(small, s.TextColor(ink), s.MaxLines(2))
			})
		})
		if p.kind >= toAsk {
			ui.Image(icons.Fox).Style(s.Width(22), s.Height(22), s.NoShrink(true))
		}
	})
	ui.Show(func() bool { return open.Get() == key }, func() {
		ui.Column().Style(s.Margin(0, 16, 12, 16), s.Padding(12), s.Gap(8), s.Radius(10), s.Background(quiet)).Children(more)
	})
}
