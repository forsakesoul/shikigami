package view

import (
	"slices"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// tunes tells whether anything about how a chat is answered can be set. An
// older shikigami knows of none of it.
func (m *Model) tunes(c desk.Chat) bool { return c.Limit != nil || m.snap.Peek().Marks != nil }

// most are the numbers of messages an hour to choose from: none first where
// that is possible, and the one that holds now if it is another.
func most(l *desk.Limit) []int {
	list := []int{10, 20, 30, 60}
	if l == nil {
		return list
	}
	if l.Free {
		list = append(list, 0)
	}
	if !slices.Contains(list, l.Most) {
		list = append(list, l.Most)
	}
	slices.Sort(list)
	return list
}

// tuneDialog is how one chat is answered, the same on the Mac and on a phone.
// Everything holds at once.
func (m *Model) tuneDialog() {
	ui.DialogFor(m.tuning, func(c *desk.Chat, panel ui.Element) {
		t, n := m.T.Tune, m.T.Net
		now := func() desk.Chat { return m.chatOf(c.ID) }
		width := float32(420)
		if onPhone {
			width = 358
		}
		panel.Label(t.Title(c.Name)).Style(s.Width(width), s.Padding(20), s.Gap(16), s.Radius(14))
		ui.Row().Style(s.Gap(12)).Children(func() {
			m.likeness(*c, 36)
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(t.Title(c.Name)).Style(heading)
				ui.Text(m.T.Kind(c.App, c.Scope)).Style(small, oneLine)
			})
			iconButton(icons.X, n.Close, func() { m.tuning.Set(nil) })
		})
		ui.Show(func() bool { return m.snap.Get().Marks != nil }, func() {
			ui.Column().Style(s.Gap(8)).Children(func() {
				ui.Text(n.MarkTitle).Style(strong)
				m.options(n.MarkTitle, func() int { return max(slices.Index(marks, now().Mark), 0) }, func(i int) {
					m.Do(desk.Action{Do: desk.NoteMark, Tag: "chats", ID: c.ID, App: c.App, Text: marks[i]})
				}, m.follow(), n.MarkOn, n.MarkOff).Style(s.AlignSelf(s.Start))
			})
		})
		ui.Show(func() bool { return now().Limit != nil }, func() {
			ui.Column().Style(s.Gap(8)).Children(func() {
				ui.Text(t.Most).Style(strong)
				// Another number that was set in the terminal is one of them while it holds.
				ui.DynamicOn(func() int {
					if l := now().Limit; l != nil && !slices.Contains([]int{0, 10, 20, 30, 60}, l.Most) {
						return l.Most
					}
					return 0
				}, func(int) {
					list := most(ui.Untrack(now).Limit)
					var names []string
					for _, k := range list {
						if k == 0 {
							names = append(names, t.None)
						} else {
							names = append(names, strconv.Itoa(k))
						}
					}
					m.options(t.Most, func() int {
						if l := now().Limit; l != nil {
							return max(slices.Index(list, l.Most), 0)
						}
						return 0
					}, func(i int) {
						a := desk.Action{Do: desk.ChatLimit, ID: c.ID, App: c.App}
						if list[i] != 0 {
							a.Text = strconv.Itoa(list[i])
						}
						m.Do(a)
					}, names...).Style(s.AlignSelf(s.Start))
				})
				ui.Text(func() string {
					if l := now().Limit; l != nil && l.Until.After(m.now.Get()) {
						return t.Full(l.Until)
					}
					return t.Counts
				}).Style(small)
				if c.App == desk.WeChat {
					ui.Text(t.Risk).Style(small, s.TextColor(func() s.Color {
						if l := now().Limit; l != nil && l.Most > 10 {
							return amber
						}
						return s.Palette.TextMuted
					}))
				}
			})
		})
	})
}
