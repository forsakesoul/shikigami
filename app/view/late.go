package view

import (
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// late says once that shikigami is far behind, or cannot look for a newer
// version. Not beside the card that offers the same.
func (m *Model) late() {
	ui.DynamicOn(func() desk.Late {
		x := m.snap.Get().Update
		if x == nil || x.Late == nil || m.Updates.Get().says() != "" {
			return desk.Late{}
		}
		return *x.Late
	}, func(x desk.Late) {
		if x.Title == "" {
			return
		}
		amberNote(x.Title, x.Text, func() {
			if x.Can && m.Updater != nil {
				button(m.T.Update.Do, nil, primary, m.Updater.Update)
			}
			iconButton(icons.X, m.T.Update.Close, func() { m.Do(desk.Action{Do: desk.LateSeen}) }).Disabled(m.locked)
		})
	})
}
