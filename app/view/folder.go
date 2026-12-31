package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func (m *Model) confirmFolder() {
	button(m.T.Folder.Go, icons.ExternalLink, primary, func() { m.Do(desk.Action{Do: desk.ConfirmFolder}) }).Disabled(m.locked)
}

// folderCard is on the overview and at the end of the first use, while the next
// session for a chat would wait for somebody to confirm its folder.
func (m *Model) folderCard() {
	t := m.T.Folder
	ui.Show(func() bool { return m.snap.Get().Folder == "needed" }, func() {
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				glyph(icons.ShieldCheck, toneWait, 40)
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(4)).Children(func() {
					ui.Text(t.Title).Style(heading)
					ui.Text(t.Text).Style(small)
				})
			})
			ui.Row().Style(s.Justify(s.End)).Children(m.confirmFolder)
		})
	})
}

// folderSetting is there for everybody until it is confirmed: a session just for
// a group always starts in that folder.
func (m *Model) folderSetting() {
	ui.Show(func() bool { return m.snap.Get().Folder != "" }, func() {
		m.item("folder", func() { setting(m.T.Folder.Title, m.T.Folder.Text, m.confirmFolder) })
		line()
	})
}
