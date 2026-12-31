package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// ReadStats asks how the anonymous count stands.
func (m *Model) ReadStats() { m.tellStats("", nil) }

// tellStats passes on the user's word. It goes past the service, which may be
// locked or not there: no has to work at any time.
func (m *Model) tellStats(word string, then func()) {
	if m.Counter == nil {
		return
	}
	go func() {
		x, err := m.Counter(word)
		m.post(func() {
			switch {
			case err == nil:
				m.Stats.Set(x)
				if then != nil {
					then()
				}
			case word != "":
				m.fail(err) // the card and the switch stay as they were
			}
		})
	}()
}

// counting explains the anonymous count once. Until the user answers, nothing
// is sent, and it stays without coming to the front. Both answers look alike.
func (m *Model) counting() {
	t := m.T.Stats
	ui.Show(func() bool { x := m.Stats.Get(); return x.Counted && x.State == desk.StatsAsk }, func() {
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				glyph(icons.ShieldCheck, toneAccent, 40)
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(4)).Children(func() {
					title, text := t.Title, t.Text
					if ui.Untrack(m.Stats.Get).Again {
						title, text = t.NewTitle, t.New
					}
					ui.Text(title).Style(heading)
					ui.Text(text).Style(small)
				})
			})
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true), s.Justify(s.End)).Children(func() {
				button(t.Look, nil, bare, func() { m.letter.Set(true) })
				button(t.No, nil, plain, func() { m.tellStats("off", nil) })
				button(t.Yes, nil, plain, func() { m.tellStats("ok", nil) })
			})
		})
	})
}

func (m *Model) countSetting() {
	t := m.T.Stats
	ui.Show(func() bool { x := m.Stats.Get(); return x.Counted && x.State != "" }, func() {
		ui.Column().Style(s.Width(s.Fill)).Children(func() {
			line()
			// Made anew with every answer, so that the switch shows what is.
			ui.DynamicOn(func() statsKey { return statsKey{m.Stats.Get(), m.undone.Get()} }, func(k statsKey) {
				x := k.Stats
				on := x.State == desk.StatsOn || x.State == desk.StatsWaits || x.Again
				setting(t.Setting, func() string {
					switch x.State {
					case desk.StatsAsk:
						if x.Again {
							return t.Kept
						}
						return t.Asks
					case desk.StatsWaits:
						return t.Waits(x.At)
					case desk.StatsOff:
						return t.Off
					case desk.StatsBanned:
						if x.By == "admin" {
							return t.ByAdmin
						}
						return t.Banned
					}
					return t.On
				}, func() {
					ui.Row().Style(s.Gap(10), s.Align(s.Center), s.NoShrink(true)).Children(func() {
						if x.Next != "" {
							button(t.What, nil, plain, func() { m.letter.Set(true) })
						}
						v := ui.NewSignal(on)
						sw := ui.Switch(v, "").Label(t.Setting).Disabled(x.State == desk.StatsBanned).OnChange(func() {
							if !v.Peek() {
								m.tellStats("off", nil)
								return
							}
							// Whoever turns it on sees what that means.
							m.tellStats("on", func() { m.letter.Set(true) })
						})
						if x.State == desk.StatsBanned {
							sw.Tooltip(t.Why(x.By, x.Path))
						}
					})
				})
			})
		})
	})
}

type statsKey struct {
	desk.Stats
	undone int
}

// letterDialog shows the report itself.
func (m *Model) letterDialog() {
	t := m.T.Stats
	ui.Dialog(m.letter, func(panel ui.Element) {
		x := ui.Untrack(m.Stats.Get)
		panel.Label(t.Title).Style(s.Width(480), s.Padding(24), s.Gap(10), s.Radius(14))
		ui.Text(t.Title).Style(heading)
		ui.Text(t.Text).Style(small)
		letter := func(about, text string) {
			if text == "" {
				return
			}
			ui.Text(about).Style(strong, s.Margin(6, 0, 0, 0))
			ui.Column().Style(s.Padding(10, 14), s.Radius(10), s.Background(s.Palette.Surface)).Children(func() {
				ui.Text(text).Style(s.Font("monospace"), s.FontSize(12), s.LineHeight(1.5)).Selectable()
			})
		}
		if x.State == desk.StatsAsk && !x.Again {
			letter(t.Like, x.Next)
		} else {
			letter(t.Next(x.At), x.Next)
			letter(t.Like, x.Like)
		}
		ui.Row().Style(s.Justify(s.End), s.Margin(6, 0, 0, 0)).Children(func() {
			button(m.T.Update.Close, nil, plain, func() { m.letter.Set(false) }).Focus()
		})
	})
}
