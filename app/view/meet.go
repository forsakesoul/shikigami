package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// strangers tells that no chats are read yet: hardly anybody is known then, and
// the graph stays empty.
func (m *Model) strangers() bool {
	x := m.snap.Get()
	return !m.afar() && x.Net != nil && !x.Learning.On && !m.appless()
}

// meet offers to get to know the people, where they are missed: above the page
// of people and on the Overview, not only in the settings.
func (m *Model) meet() {
	t := m.T.Net
	ui.Show(m.strangers, func() {
		ui.Row().Style(card, s.Padding(16, 18), s.Gap(14), s.Align(s.Center), s.Wrap(true)).Children(func() {
			glyph(icons.Users, toneAccent, 40)
			ui.Column().Style(s.Grow(1), s.Basis(300), s.MinWidth(0), s.Gap(2)).Children(func() {
				ui.Text(t.Meet).Style(heading)
				ui.Text(t.MeetSub).Style(small)
			})
			ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
				ui.For(m.learnApps, func(a desk.App) desk.App { return a }, func(a desk.App) { button(t.MeetFrom(t.Apps[string(a)]), nil, plain, m.toLearning) })
				button(t.ReadAll, nil, primary, func() { m.Do(desk.Action{Do: desk.Learn, App: desk.Lark}) }).Disabled(m.locked)
			})
		})
	})
}

// toLearning opens where all that is learned from can be chosen.
func (m *Model) toLearning() {
	if m.page.Peek() != pagePeople {
		m.Go(pagePeople)
	}
	m.peopleTab.Set(4)
}
