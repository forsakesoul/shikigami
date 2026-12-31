package view

import (
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/words"
)

// rereadAfter keeps the window and the page that come up together from asking twice.
const rereadAfter = 3 * time.Second

// reread reads the anonymous count and the noted problems anew, where they
// show: commands and sessions change both behind the app's back (#650).
func (m *Model) reread() {
	if p := m.page.Peek(); p != pageSettings && p != pageDaily || time.Since(m.rereadAt) < rereadAfter {
		return
	}
	m.rereadAt = time.Now()
	m.ReadStats()
	m.ReadProblems()
}

// ReadStats asks how the anonymous count stands.
func (m *Model) ReadStats() { m.tellStats("", nil) }

// tellStats passes on the user's word, or "shown" when they closed the window
// without one. It goes past the service, which may be locked or not there: no
// has to work at any time.
func (m *Model) tellStats(word string, then func()) {
	if m.Counter == nil {
		return
	}
	if word != "" {
		m.statsClicks++
	}
	clicks := m.statsClicks
	go func() {
		x, err := m.Counter(word)
		m.post(func() {
			switch {
			case word == "" && m.statsClicks != clicks: // read before the click, whose own answer is newer
			case err == nil:
				m.Stats.Set(x)
				if x.State != desk.StatsAsk {
					m.asked.Set(false)
				} else {
					m.askCount()
				}
				if then != nil {
					then()
				}
			case word != "" && word != "shown":
				m.fail(err) // the window and the switch stay as they were
			}
		})
	}()
}

// mayAsk: the window has not asked yet, and nothing is in its way. On a new
// Mac that is right after the last step of the first use.
func (m *Model) mayAsk() bool {
	x := m.Stats.Get()
	return x.Pop && x.Counted && x.State == desk.StatsAsk && m.phase.Get() == ready && m.snap.Get().First == ""
}

func (m *Model) askCount() {
	if !m.popped && ui.Untrack(m.mayAsk) && !m.Unsaved() {
		m.popped = true
		m.asked.Set(true)
	}
}

// countDialog asks about the anonymous count, once. Both answers look alike and
// neither is chosen beforehand: Return closes it, which is no answer. Nothing is
// sent without one, and the card stays on the first page.
func (m *Model) countDialog() {
	t := m.T.Stats
	ui.Dialog(m.asked, func(panel ui.Element) {
		x := ui.Untrack(m.Stats.Get)
		title, why, free, points, items, all, rules, letter := t.Title, t.Why, t.Free, t.Points, t.Items, t.All, t.Rules, x.Next
		pictures := []*ui.SVG{icons.ShieldCheck, icons.Monitor, icons.Gauge}
		if x.Again {
			title, why, free, all, rules, letter = t.NewTitle, t.NewWhy, t.NewFree, t.NewAll, t.NewRules, x.Like
			points = append(points[:1:1], t.NewPoints...)
			items = items[len(items)-words.NewItems:]
			pictures[2] = icons.CirclePause
		}
		panel.Label(title).Style(s.Width(480), s.Padding(20, 24), s.Gap(8), s.Radius(14))
		ui.Row().Style(s.Align(s.Start), s.Gap(12)).Children(func() {
			ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.LineHeight(1.45), s.Grow(1), s.Basis(0), s.MinWidth(0))
			iconButton(icons.X, m.T.Update.Close, m.CloseCount)
		})
		// Title and answers stay in sight, also in the smallest window.
		room := ui.Current().Size()
		ui.ScrollView().Style(s.Dynamic(func() s.Attr { return s.MaxHeight(max(120, room.Get().Height-180)) }), s.Margin(0, -12), s.Padding(0, 12)).Children(func() {
			ui.Column().Style(s.Gap(14)).Children(func() {
				ui.Column().Children(func() {
					ui.Text(why).Style(normal)
					ui.Text(free).Style(strong)
				})
				for i, p := range points {
					look := toneAccent
					if i == 0 {
						look = toneGood
					}
					ui.Row().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
						glyph(pictures[i], look, 30)
						ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0)).Children(func() {
							ui.Text(p.Title).Style(strong)
							ui.Text(p.Text).Style(small)
						})
					})
				}
				ui.Column().Style(s.Gap(8), s.Padding(0, 0, 0, 42), s.Align(s.Stretch)).Children(func() {
					open, raw := ui.NewSignal(false), ui.NewSignal(false)
					unfold(open, all, t.Fold)
					ui.Show(open.Get, func() {
						ui.Column().Style(s.Padding(10, 14), s.Gap(4), s.Radius(10), s.Background(quiet)).Children(func() {
							for _, x := range items {
								ui.Row().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
									ui.Text("·").Style(small)
									ui.Text(x).Style(small, s.TextColor(s.Palette.Text), s.Grow(1), s.Basis(0), s.MinWidth(0))
								})
							}
							if letter == "" {
								return
							}
							unfold(raw, t.Look, t.Hide)
							ui.Show(raw.Get, func() {
								ui.Text(letter).Style(s.Font("monospace"), s.FontSize(12), s.LineHeight(1.5)).Selectable()
							})
						})
					})
				})
				ui.Text(rules + m.T.Space + t.Change).Style(small)
			})
		})
		ui.Row().Style(s.Gap(10), s.Margin(6, 0, 0, 0)).Children(func() {
			for _, b := range []struct{ label, word string }{{t.No, "off"}, {t.Yes, "ok"}} {
				button(b.label, nil, plain, func() { m.tellStats(b.word, nil) }).Style(s.Grow(1), s.Basis(0), s.Height(36))
			}
		})
	})
	ui.Watch(m.mayAsk, func(may, _ bool) {
		if may {
			m.askCount()
		}
	})
	ui.Watch(m.asked.Get, func(open, was bool) {
		if was && !open && m.Stats.Peek().State == desk.StatsAsk {
			m.tellStats("shown", nil)
		}
	})
}

// unfold is the button that shows more, and less again.
func unfold(open *ui.Signal[bool], more, less string) {
	ui.Row().Children(func() {
		button(func() string {
			if open.Get() {
				return less
			}
			return more
		}, nil, bare, func() { open.Set(!open.Peek()) }).Style(s.TextColor(accent), s.Height(24), s.Padding(0), s.Hover(s.TextColor(accent)))
	})
}

// CloseCount closes the window that asks, also as the app's own is closed.
func (m *Model) CloseCount() { m.asked.Set(false) }

// counting stays on the first page until there is an answer.
func (m *Model) counting() {
	t := m.T.Stats
	ui.Show(func() bool { x := m.Stats.Get(); return x.Counted && x.State == desk.StatsAsk }, func() {
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				glyph(icons.ShieldCheck, toneAccent, 40)
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(4)).Children(func() {
					title := t.Title
					if ui.Untrack(m.Stats.Get).Again {
						title = t.NewTitle
					}
					ui.Text(title).Style(heading)
					ui.Text(t.Short).Style(small)
				})
			})
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true), s.Justify(s.End)).Children(func() {
				button(t.No, nil, plain, func() { m.tellStats("off", nil) })
				button(t.Open, nil, plain, func() { m.asked.Set(true) })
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
				m.item("count", func() {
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
								sw.Tooltip(t.Reason(x.By, x.Path))
							}
						})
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
		panel.Label(t.Setting).Style(s.Width(480), s.Padding(24), s.Gap(10), s.Radius(14))
		ui.Text(t.Setting).Style(heading)
		ui.Text(t.Rules).Style(small)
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
