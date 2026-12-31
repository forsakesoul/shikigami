package view

import (
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// decideFor is what the sessions of others ask the user, a part for each
// person. The user picks an option or writes, and it goes out as their answer.
func (m *Model) decideFor() {
	people := func() (out []string) {
		for _, q := range m.snap.Get().Decide {
			if !q.Sides && !slices.Contains(out, q.Name) {
				out = append(out, q.Name)
			}
		}
		return
	}
	ui.For(people, func(name string) string { return name }, func(name string) {
		of := func() []desk.Dilemma {
			return slices.DeleteFunc(slices.Clone(m.snap.Get().Decide), func(q desk.Dilemma) bool { return q.Sides || q.Name != name })
		}
		section(m.T.Decide.Title(name), func() {
			ui.For(of, func(q desk.Dilemma) string { return q.ID }, func(q desk.Dilemma) {
				between(func() bool { l := of(); return len(l) == 0 || l[0].ID == q.ID })
				m.toDecide(q)
			})
			line()
			ui.Row().Style(row).Children(func() { ui.Text(m.T.Decide.Sub).Style(small) })
		})
	})
	groups := func() []desk.Dilemma {
		return slices.DeleteFunc(slices.Clone(m.snap.Get().Decide), func(q desk.Dilemma) bool { return !q.Sides })
	}
	ui.For(groups, func(q desk.Dilemma) string { return q.ID }, func(q desk.Dilemma) {
		section(q.Name, func() { m.toDecide(q) })
	})
}

func (m *Model) toDecide(q desk.Dilemma) {
	t, draft := m.T.Decide, m.answer(q.ID)
	written := func() string { return strings.TrimSpace(draft.Get()) }
	ui.Column().Style(s.Padding(12, 16), s.Gap(6)).Children(func() {
		ui.Row().Style(s.Gap(6)).Children(func() {
			ui.Text(q.Question).Style(strong, s.MinWidth(0)).Selectable()
			ui.Text(m.ago(q.At)).Style(small, s.NoWrap(true), s.NoShrink(true), s.Grow(1))
			if !q.Sides {
				button(t.Skip, nil, bare, func() { m.Do(desk.Action{Do: desk.DropFor, ID: q.ID}) }).Label(t.Skip + " " + q.Question).Disabled(m.locked)
			}
		})
		ui.Text(q.Background).Style(small).Selectable()
		for i, o := range q.Options {
			letter, tag := string(rune('A'+i)), ""
			if q.Sides {
				tag = "sides"
			}
			ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
				button(letter, nil, plain, func() {
					m.Do(desk.Action{Do: desk.PickFor, ID: q.ID, Name: q.Name, Tag: tag, Text: letter})
				}).Label(q.Question + " " + letter + ". " + o).Disabled(m.locked)
				ui.Text(o).Style(normal, s.MinWidth(0))
				if i == q.Best {
					ui.Text(t.Best).Style(small, s.NoWrap(true), s.NoShrink(true))
				}
			})
		}
		if q.Sides {
			ui.Text(t.Otherwise(q.Otherwise)).Style(small)
			return
		}
		ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
			ui.TextArea(draft).Lines(1, 4).Placeholder(t.Write).Label(t.Write+" "+q.Question).
				Style(s.Grow(1), s.MinWidth(0), s.MinHeight(0), s.FontSize(13))
			button(t.Send, icons.Send, plain, func() {
				m.Do(desk.Action{Do: desk.SayFor, ID: q.ID, Name: q.Name, Text: ui.Untrack(written)})
			}).Label(t.Send + " " + q.Question).Disabled(func() bool { return m.locked.Get() || written() == "" })
		})
		ui.Text(t.Otherwise(q.Otherwise)).Style(small)
	})
}
