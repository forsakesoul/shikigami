package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// behind says that shikigami itself is older than this app, wherever a page
// then shows less than it should. Mostly it is brought up to date by itself.
func (m *Model) behind() {
	t := m.T
	ui.DynamicOn(func() desk.Behind { return m.snap.Get().Behind }, func(b desk.Behind) {
		if b == desk.UpToDate {
			return
		}
		ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(amberTint), s.NoShrink(true)).Children(func() {
			ui.Icon(icons.CircleAlert).Style(s.Width(16), s.Height(16), s.TextColor(amber), s.NoShrink(true))
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(t.Behind).Style(strong)
				sub := t.BehindSub
				switch b {
				case desk.Renewing:
					sub = t.BehindNow
				case desk.NoNewer:
					sub = t.BehindWait
				}
				ui.Text(sub).Style(small, s.TextColor(s.Palette.Text))
			})
			if b == desk.Old {
				button(t.BehindDo, nil, primary, func() { m.Do(desk.Action{Do: desk.Renew}) })
			}
		})
	})
}
