package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/icons"
)

const sponsors = "https://github.com/sponsors/leeguooooo"

// supportRow is in the settings of a computer and nowhere else: nothing asks
// for it, and nobody counts who opens it. A phone does not have it, as the App
// Store takes no payments beside its own.
func (m *Model) supportRow() {
	t := m.T.Support
	m.item("support", func() {
		setting(t.Title, t.Sub, func() {
			button(t.Open, nil, plain, func() { m.supporting.Set(true) }).Label(t.Title)
		})
	})
}

// supportDialog has two ways to give: the codes, first in Chinese, and a card.
func (m *Model) supportDialog() {
	if onPhone {
		return
	}
	t := m.T.Support
	ui.DialogFor(m.supporting, func(_ bool, panel ui.Element) {
		codes := ui.NewSignal(m.T.Locale == "zh-Hans")
		panel.Label(t.Title).Style(s.Width(460), s.Padding(20, 24), s.Gap(14), s.Radius(14))
		ui.Row().Style(s.Align(s.Center)).Children(func() {
			ui.Text(t.Title).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.Grow(1))
			iconButton(icons.X, m.T.Update.Close, func() { m.supporting.Set(false) })
		})
		ui.Text(t.Say).Style(normal, s.TextColor(s.Palette.TextMuted))
		ui.DynamicOn(codes.Get, func(on bool) {
			ui.Column().Style(s.Gap(14)).Children(func() {
				if on {
					m.payCodes()
				} else {
					ui.Column().Style(card, s.Padding(16), s.Gap(10), s.Align(s.Start)).Children(func() {
						ui.Text(t.CardSub).Style(small)
						button(t.Card, icons.ExternalLink, primary, func() { openLink(sponsors) })
					})
				}
				other := t.Codes
				if on {
					other = t.Cards
				}
				ui.Row().Style(s.Justify(s.End)).Children(func() { button(other, nil, bare, func() { codes.Set(!on) }) })
			})
		})
	})
}

func (m *Model) payCodes() {
	t := m.T.Support
	wechat, ali, err := icons.Codes()
	if err != nil {
		ui.Text(t.Failed).Style(small)
		return
	}
	ui.Row().Style(s.Gap(16), s.Justify(s.Center), s.Align(s.Start)).Children(func() {
		for _, x := range []struct {
			name string
			code *ui.Bitmap
		}{{t.WeChat, wechat}, {t.Ali, ali}} {
			w, h := ui.ImageSize(x.code)
			ui.Column().Style(s.Gap(6), s.Align(s.Center)).Children(func() {
				ui.Image(x.code).Label(x.name).Style(s.Width(196), s.Height(196*h/w), s.Radius(10))
				ui.Text(x.name).Style(small)
			})
		}
	})
}
