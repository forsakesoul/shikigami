package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const weChatReport = "https://ithome.com/1/036/601.htm"

// weChatNews tells once what WeChat announced. Whoever connects it now reads
// that before.
func (m *Model) weChatNews() {
	t := m.T.WxNews
	ui.Show(func() bool { return m.snap.Get().WeChatNews }, func() {
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				glyph(icons.CircleAlert, toneWait, 40)
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(4)).Children(func() {
					ui.Text(t.Title).Style(heading)
					ui.Text(t.Text).Style(small)
				})
			})
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true), s.Justify(s.End)).Children(func() {
				button(t.Look, icons.ExternalLink, bare, func() { openLink(weChatReport) })
				button(t.OK, nil, plain, func() { m.Do(desk.Action{Do: desk.WeChatSeen}) }).Disabled(m.locked)
			})
		})
	})
}
