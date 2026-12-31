package view

import (
	"fmt"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// awayRows is how many of each kind show before the user asks for all.
const awayRows = 5

// away is the user's own leave while it is set, and afterwards what others
// decided for them and what the sessions did by themselves. What waits for the
// user and what is open have their place on this page anyway.
func (m *Model) away() {
	ui.DynamicOn(func() string { return fmt.Sprintf("%+v", m.snap.Get().Away) }, func(string) {
		x := ui.Untrack(m.snap.Get).Away
		switch {
		case x == nil:
		case x.On:
			m.onLeave(x)
		default:
			m.afterLeave(x)
		}
	})
	m.settledLately()
}

// settledLately is what others decided for the user while they were not on leave.
func (m *Model) settledLately() {
	ui.DynamicOn(func() string { return fmt.Sprintf("%+v", m.snap.Get().Lately) }, func(string) {
		if x := ui.Untrack(m.snap.Get).Lately; len(x) > 0 {
			m.afterLeave(&desk.Away{Decided: x})
		}
	})
}

func (m *Model) onLeave(x *desk.Away) {
	title := m.T.Away.Now
	if x.From > ui.Untrack(m.today) {
		title = m.T.Leaves.Mine
	}
	section(title, func() { m.myLeave(x) })
}

func (m *Model) afterLeave(x *desk.Away) {
	t, whole := m.T.Away, ui.NewSignal(false)
	title, days := t.Back, x.Days
	if days == "" {
		title, days = t.Lately, t.LatelySub
	}
	section(title, func() {
		ui.Row().Style(row).Children(func() {
			ui.Text(days).Style(small, s.Grow(1), s.MinWidth(0))
			button(t.Seen, icons.Check, plain, func() { m.Do(desk.Action{Do: desk.SeenAway}) }).Disabled(m.locked)
		})
		rows := func(all bool) {
			for i, d := range x.Decided {
				if all == (i >= awayRows) {
					line()
					m.settled(d)
				}
			}
			for i, d := range x.Did {
				if all == (i >= awayRows) {
					line()
					m.deed(d)
				}
			}
		}
		rows(false)
		more := max(0, len(x.Decided)-awayRows) + max(0, len(x.Did)-awayRows)
		ui.Show(whole.Get, func() { rows(true) })
		ui.Show(func() bool { return more > 0 && !whole.Get() }, func() {
			line()
			ui.Row().Style(s.Padding(6, 10)).Children(func() { button(t.More(more), nil, bare, func() { whole.Set(true) }) })
		})
	})
}

func (m *Model) settled(d desk.Settled) {
	t := m.T.Away
	icon, look, answer := icons.CircleCheck, toneGood, t.Yes
	switch {
	case d.Answer == "no":
		icon, look, answer = icons.CircleSlash, toneQuiet, t.No
	case d.Said != "":
		answer = "“" + strings.Join(strings.Fields(d.Said), " ") + "”"
	}
	stage := t.NotBegun
	if d.Begun {
		stage = t.Begun
	} else if d.Answer == "no" {
		stage = ""
	}
	who := t.Decided(d.Who)
	if d.Unasked {
		who = t.Unasked(d.Who)
	}
	first, _, _ := strings.Cut(d.Text, "\n")
	title, about := first, ""
	if d.Result != "" {
		title, about, stage = d.Result, first, ""
	}
	// The time of the day, as this is read hours later.
	clock := func(at time.Time) string {
		if x := m.clock(at); x == at.Local().Format("15:04") {
			return x
		} else {
			return x + " " + at.Local().Format("15:04")
		}
	}
	ui.Row().Style(row).Children(func() {
		glyph(icon, look, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(title).Style(strong, s.MaxLines(2))
			if about != "" {
				ui.Text(about).Style(small, s.MaxLines(2))
			}
			ui.Text(func() string { return dotted(who, answer, clock(d.At), stage) }).Style(small, s.MaxLines(3))
			if !d.Done.IsZero() {
				ui.Text(func() string { return t.DoneAt(clock(d.Done)) }).Style(small)
			}
			if d.Met != "" {
				ui.Text(t.Met+": "+d.Met).Style(small, s.MaxLines(3))
			}
			if d.Undo != "" {
				ui.Text(t.Undo+": "+d.Undo).Style(small, s.MaxLines(3))
			}
		})
		if d.Change {
			button(t.Change, nil, plain, func() { m.Do(desk.Action{Do: desk.Unsettle, ID: d.ID, Name: first}) }).Label(t.Change + " " + first).Disabled(m.locked)
		}
	})
}

func (m *Model) deed(d desk.Deed) {
	ui.Row().Style(row).Children(func() {
		glyph(icons.SquareTerminal, toneAccent, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(d.Text).Style(strong, s.MaxLines(2))
			ui.Text(func() string { return dotted(d.By, m.ago(d.At)()) }).Style(small, oneLine)
			ui.Text(m.T.Away.Undo+": "+d.Undo).Style(small, s.MaxLines(3))
		})
	})
}
