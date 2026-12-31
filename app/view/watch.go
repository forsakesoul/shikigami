package view

import (
	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// folderSettings is where macOS keeps what an app may read, also after its
// question is gone.
const folderSettings = "x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders"

// WatchItem is what opens the tab that shows on-call, for a menu; empty where
// there is none.
func (m *Model) WatchItem(open func()) (label string, do func()) {
	if !m.snap.Get().Screen || m.afar() {
		return "", nil
	}
	return m.T.Menu.Watch, func() { m.take(desk.Action{Do: desk.ShowOnCall}, open) }
}

// allowOnCall says what keeps on-call from the background, and how to allow it.
func (m *Model) allowOnCall() {
	t := m.T.Menu
	ui.Row().Style(row).Children(func() {
		glyph(icons.ShieldCheck, toneWait, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(8)).Children(func() {
			ui.Column().Children(func() {
				ui.Text(t.Held).Style(strong)
				ui.Text(t.HeldHow).Style(small)
			})
			ui.Row().Style(s.Gap(6), s.Justify(s.End)).Children(func() {
				if !m.afar() {
					button(t.HeldSettings, nil, plain, func() {
						if err := mygo.Shell.OpenExternal(folderSettings); err != nil {
							m.fail(err)
						}
					})
				}
				button(t.HeldAgain, nil, primary, func() { m.Do(desk.Action{Do: desk.MoveAgain}) }).Disabled(m.locked)
			})
		})
	})
}
