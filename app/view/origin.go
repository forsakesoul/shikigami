package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// settle takes back or keeps what a session set in a chat.
func (m *Model) settle(do desk.Verb, app desk.App, chat, rule string) func() {
	return func() { m.Do(desk.Action{Do: do, ID: chat, App: app, Text: rule}) }
}

// setBy says under a rule of a chat who set it. What a session set can be taken
// back there. Nothing shows for a default.
func (m *Model) setBy(c desk.Chat, now func() desk.Chat, rule string) {
	type seen struct {
		desk.Origin
		there bool
	}
	ui.DynamicOn(func() seen {
		o, ok := now().Origins[rule]
		return seen{o, ok}
	}, func(x seen) {
		if !x.there {
			return
		}
		t := m.T.Origin
		ui.Row().Style(s.Align(s.Center), s.Gap(4), s.Wrap(true)).Children(func() {
			about := t.Of(x.Origin)
			if !x.At.IsZero() {
				about = dotted(about, m.T.Dates.Day(x.At.Local()))
			}
			ui.Text(about).Style(small, s.MinWidth(0))
			if x.By == "session" {
				button(t.Back, nil, bare, m.settle(desk.RuleBack, c.App, c.ID, rule)).Disabled(m.locked)
				button(t.Keep, nil, bare, m.settle(desk.RuleKeep, c.App, c.ID, rule)).Disabled(m.locked)
			}
		})
	})
}

// loosened is what sessions let out more of, until the user has a word on it.
func (m *Model) loosened() {
	t := m.T.Origin
	of := func() []desk.Looser { return m.snap.Get().Loosened }
	id := func(x desk.Looser) string { return x.Rule + " " + x.Chat }
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		section(t.Title, func() {
			ui.For(of, id, func(x desk.Looser) {
				between(func() bool { l := of(); return len(l) == 0 || id(l[0]) == id(x) })
				ui.Row().Style(row).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(3)).Children(func() {
						ui.Text(x.Name).Style(strong, oneLine)
						if x.Rule == "mark" {
							ui.Text(t.Mark).Style(normal)
						} else {
							ui.Text(t.Limit(x.From, x.To)).Style(normal)
						}
						ui.Row().Style(s.Gap(6)).Children(func() {
							ui.Text(t.By(x.Who)).Style(small, oneLine)
							ui.Text(m.ago(x.At)).Style(small, s.NoWrap(true), s.NoShrink(true))
						})
					})
					button(t.Keep, nil, bare, m.settle(desk.RuleKeep, x.App, x.Chat, x.Rule)).Disabled(m.locked)
					button(t.Back, nil, plain, m.settle(desk.RuleBack, x.App, x.Chat, x.Rule)).Disabled(m.locked)
				})
			})
			line()
			ui.Row().Style(row).Children(func() { ui.Text(t.Sub).Style(small, s.Grow(1), s.MinWidth(0)) })
		})
	})
}
