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
}

func (m *Model) onLeave(x *desk.Away) {
	t := m.T.Away
	section(t.Now, func() {
		ui.Row().Style(row).Children(func() {
			glyph(icons.Sun, toneAccent, 32)
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(x.Days).Style(strong)
				for _, r := range x.Rules {
					ui.Text(r).Style(small)
				}
			})
			button(t.End, nil, plain, func() { m.Do(desk.Action{Do: desk.EndAway}) }).Disabled(m.locked)
		})
	})
}

func (m *Model) afterLeave(x *desk.Away) {
	t, whole := m.T.Away, ui.NewSignal(false)
	section(t.Back, func() {
		ui.Row().Style(row).Children(func() {
			ui.Text(x.Days).Style(small, s.Grow(1), s.MinWidth(0))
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
	first, _, _ := strings.Cut(d.Text, "\n")
	ui.Row().Style(row).Children(func() {
		glyph(icon, look, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(first).Style(strong, s.MaxLines(2))
			ui.Text(func() string { return dotted(t.Decided(d.Who), answer, m.ago(d.At)(), stage) }).Style(small, s.MaxLines(3))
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
