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

// dayList is one day for a narrow screen, on the first page: the same things as
// on the page of dates, one below the other, with a click for more.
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
				return fmt.Sprint(first, m.today(), m.got(), m.agendaKey(), m.now.Get().Unix()/60)
			}, func(string) {
				ui.Untrack(func() bool { m.dayRows(); return true })
			})
		})
	})
}

func (m *Model) dayRows() {
	t := m.T.Agenda
	first, _ := m.span()
	x := m.got()
	timed, whole := m.laid(first, 1, x)
	slices.SortStableFunc(timed, func(a, b piece) int { return cmp.Compare(a.clock, b.clock) })
	begun := false
	gap := func() {
		if begun {
			line()
		}
		begun = true
	}
	for _, text := range append([]string{t.Because(x.Why)}, t.Missing(x.Unread)...) {
		if text != "" {
			gap()
			ui.Text(text).Style(small, s.Padding(10, 16))
		}
	}
	for _, b := range whole {
		gap()
		ui.Row().Style(s.Padding(10, 16), s.Gap(12), s.Align(s.Center)).Children(func() {
			ui.Text(t.AllDay).Style(small, s.Width(48), s.NoShrink(true))
			ui.Text(b.title).Style(normal, s.Grow(1), s.MinWidth(0), s.MaxLines(2))
		})
	}
	now, today := m.now.Peek(), first.Equal(midnightOf(m.now.Peek()))
	marked := !today
	mark := func() {
		if marked {
			return
		}
		marked, begun = true, false
		ui.Row().Style(s.Padding(3, 16), s.Gap(12), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Text(now.Local().Format("15:04")).Style(small, digits, s.Width(48), s.NoShrink(true), s.TextColor(red))
			ui.Box().Style(s.Grow(1), s.Height(2), s.Radius(1), s.Background(red))
		})
	}
	for _, p := range timed {
		if p.clock > hourOf(now.Local()) {
			mark()
		}
		gap()
		m.dayRow(p, today && p.to <= hourOf(now.Local()))
	}
	if len(timed)+len(whole) == 0 {
		gap()
		ui.Text(t.Nothing).Style(small, s.Padding(14, 16))
	} else if len(timed) > 0 {
		mark()
	}
}

// dayRow is one thing of the day; pressed, it says more.
func (m *Model) dayRow(p piece, over bool) {
	open := ui.NewSignal(false)
	from, until, sub, ink := clockOf(p.clock), "", "", s.Color(gray)
	switch p.kind {
	case mine:
		until = p.event.To.Local().Format("15:04")
		by := ""
		if p.event.By != "" {
			by = m.T.Agenda.By(p.event.By)
		}
		sub = dotted(p.event.Where, by)
	case agreed:
		sub = p.plan.Who
	default:
		sub = m.followNote(p.follow)
		if p.kind == toNod {
			ink = amber
		}
	}
	ui.ButtonBase().Label(from+" "+p.title).Style(s.Padding(10, 16), s.Gap(12), s.Align(s.Start), s.Width(s.Fill)).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
		ui.Column().Style(s.Width(48), s.NoShrink(true)).Children(func() {
			ui.Text(from).Style(strong, digits, s.When(over, s.TextColor(gray)))
			if until != "" {
				ui.Text(until).Style(small, digits)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(p.title).Style(strong, s.MaxLines(2), s.When(over, s.TextColor(gray)))
			if sub != "" {
				ui.Text(sub).Style(small, s.TextColor(ink), s.MaxLines(2))
			}
		})
		if p.kind == toAsk || p.kind == toNod || p.kind == settledAsk {
			ui.Image(icons.Fox).Style(s.Width(22), s.Height(22), s.NoShrink(true))
		}
	})
	ui.Show(open.Get, func() {
		ui.Column().Style(s.Margin(0, 16, 12, 16), s.Padding(12), s.Gap(8), s.Radius(10), s.Background(quiet)).Children(func() {
			switch p.kind {
			case mine:
				m.aboutEvent(p.event)
			case agreed:
				m.aboutPlan(p.plan)
			default:
				m.aboutFollow(p, func() { open.Set(false) })
			}
		})
	})
}

var _ = desk.Agenda{}
