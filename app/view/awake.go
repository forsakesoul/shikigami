package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func (m *Model) stayAwake() desk.Awake {
	if x := m.snap.Get().Awake; x != nil {
		return *x
	}
	return desk.Awake{}
}

// offerAwake asks once, when the first chat is covered, whether the Mac may
// fall asleep.
func (m *Model) offerAwake() {
	t := m.T.Awake
	ui.Show(func() bool { return m.stayAwake().Ask }, func() {
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				glyph(icons.Moon, toneAccent, 40)
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(4)).Children(func() {
					ui.Text(t.Ask).Style(heading)
					ui.Text(t.Why).Style(small)
				})
			})
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true), s.Justify(s.End)).Children(func() {
				button(t.No, nil, plain, func() { m.Do(desk.Action{Do: desk.MaySleep}) }).Disabled(m.locked)
				button(t.Yes, nil, primary, func() { m.Do(desk.Action{Do: desk.StayAwake}) }).Disabled(m.locked)
			})
		})
	})
}

func (m *Model) awakeSetting() {
	t := m.T.Awake
	ui.Show(func() bool { return m.snap.Get().Awake != nil }, func() {
		plate(func() {
			m.item("awake", func() {
				setting(t.Setting, t.Sub, func() {
					m.toggle(t.Setting, func() bool { return m.stayAwake().On }, m.pair(desk.StayAwake, desk.MaySleep, ""))
				})
			})
		})
	})
}
