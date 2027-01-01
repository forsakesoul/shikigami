package view

import (
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func (m *Model) phonePair(pair desk.Pair, detail func(string)) {
	t := m.T.Memory
	caption(t.Same)
	ui.Column().Style(card, s.NoShrink(true)).Children(func() {
		show := func(id, title, outcome string) {
			pressable(title, func() { detail(id) }, func() {
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
					ui.Text(title).Style(strong)
					if outcome != "" {
						ui.Text(outcome).Style(small)
					}
				})
				ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.NoShrink(true))
			})
		}
		show(pair.A.ID, pair.A.Title, pair.A.Outcome)
		line()
		show(pair.B.ID, pair.B.Title, pair.B.Outcome)
	})
	answer := func(verb desk.Verb) {
		m.phoneEdit(desk.Action{Do: verb, ID: pair.ID, Name: dotted(pair.A.Title, pair.B.Title)})
	}
	ui.Row().Style(s.Wrap(true), s.Gap(8), s.NoShrink(true)).Children(func() {
		button(t.SameNo, nil, plain, func() { answer(desk.OtherThing) }).Style(s.Height(44), s.Grow(1)).Disabled(m.locked)
		button(t.SameYes, nil, plain, func() { answer(desk.SameThing) }).Style(s.Height(44), s.Grow(1)).Disabled(m.locked)
	})
}

func (m *Model) phoneMatterActions(id, title string) {
	t := m.T.Memory
	naming := ui.NewSignal(false)
	ui.DynamicOn(naming.Get, func(on bool) {
		if !on {
			ui.Row().Style(s.Wrap(true), s.Gap(8), s.NoShrink(true)).Children(func() {
				button(t.Rename, icons.PencilLine, plain, func() { naming.Set(true) }).Style(s.Height(44), s.Grow(1)).Disabled(m.locked)
				button(t.Forget, icons.Trash2, danger, func() {
					m.phoneEdit(desk.Action{Do: desk.ForgetThing, ID: id, Name: title})
				}).Style(s.Height(44), s.Grow(1)).Disabled(m.locked)
			})
			return
		}
		name := ui.NewSignal(title)
		save := func() {
			if !naming.Peek() || m.locked.Peek() {
				return
			}
			naming.Set(false)
			m.phoneEdit(desk.Action{Do: desk.NameThing, ID: id, Text: strings.TrimSpace(name.Peek()), Name: title})
		}
		ui.TextInput(name).Placeholder(t.NewName).OnSubmit(save).Label(t.NewName).Style(s.Height(44), s.NoShrink(true))
		ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			button(m.T.Cancel, nil, plain, func() { naming.Set(false) }).Style(s.Height(44), s.Grow(1))
			button(t.Save, nil, primary, save).Style(s.Height(44), s.Grow(1)).Disabled(m.locked)
		})
	})
}
