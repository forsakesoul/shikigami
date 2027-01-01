package view

import (
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func (m *Model) notify() desk.Notify {
	if n := m.snap.Get().Notify; n != nil {
		return *n
	}
	return desk.Notify{Allowed: true}
}

// muted: macOS shows no notifications, and something would need them.
func (m *Model) muted() bool {
	n := m.notify()
	return !n.Allowed && (n.Decide != desk.OnIsland || m.NoIsland)
}

// noNotices says that macOS shows none, wherever that matters.
func (m *Model) noNotices() {
	t := m.T.Notify
	ui.Show(m.muted, func() {
		ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(amberTint), s.NoShrink(true)).Children(func() {
			ui.Icon(icons.CircleAlert).Style(s.Width(16), s.Height(16), s.TextColor(amber), s.NoShrink(true))
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(t.Denied).Style(strong)
				ui.Text(func() string {
					if m.noLark() {
						return t.DeniedIsland
					}
					return t.DeniedSub
				}).Style(small, s.TextColor(s.Palette.Text))
			})
			button(t.Allow, nil, primary, func() { m.AllowNotices() })
		})
	})
}

// noticeSection is how the user wants to be told things.
func (m *Model) noticeSection() {
	t := m.T.Notify
	ui.Show(func() bool { return m.snap.Get().Notify != nil }, func() {
		if m.host == nil {
			m.noNotices()
		}
		plate(func() {
			set := func(what, value string) { m.Do(desk.Action{Do: desk.NoticeSet, ID: what, Text: value}) }
			kind := func(id, title, about string, is func(desk.Notify) desk.How) {
				ways := []string{string(desk.OnIsland), string(desk.Banner), string(desk.List), string(desk.Never)}
				if id == "fyi" || m.NoIsland {
					ways = ways[1:] // it can wait
				}
				now := func() string {
					if how := is(m.notify()); how != desk.OnIsland || !m.NoIsland {
						return string(how)
					}
					return string(desk.Banner)
				}
				m.item(id, func() {
					setting(title, about, func() {
						m.pick(title, ways, 150, now,
							func(v string) string { return t.How[desk.How(v)] }, func(v string) { set(id, v) })
					})
				})
				line()
			}
			kind("decide", t.Decide, t.DecideSub, func(n desk.Notify) desk.How { return n.Decide })
			kind("fault", t.Fault, t.FaultSub, func(n desk.Notify) desk.How { return n.Fault })
			kind("fyi", t.FYI, t.FYISub, func(n desk.Notify) desk.How { return n.FYI })
			ui.Show(func() bool { return !m.noLark() }, func() {
				m.item("away", func() {
					setting(t.Lark, t.LarkSub, func() {
						m.toggle(t.Lark, func() bool { return m.notify().Lark }, func(on bool) { set("lark", onOff(on)) })
					})
				})
				line()
			})
			ui.Show(func() bool { return m.noLark() && m.notify().App != "" }, func() {
				app := ui.Untrack(func() string { return m.notify().App })
				m.item("away", func() {
					setting(t.Away(app), t.AwaySub, func() {
						m.toggle(t.Away(app), func() bool { return m.notify().Lark }, func(on bool) { set("lark", onOff(on)) })
					})
				})
				line()
			})
			m.item("quiet", func() {
				setting(t.Quiet, func() string {
					if n := m.notify(); n.From == n.To {
						return t.NeverQuiet
					}
					return t.QuietSub
				}, func() {
					var hours []string
					for h := range 24 {
						hours = append(hours, strconv.Itoa(h))
					}
					clock := func(v string) string { return v + ":00" }
					ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
						m.pick(t.From, hours, 84, func() string { return strconv.Itoa(m.notify().From) }, clock, func(v string) { set("from", v) })
						ui.Text("–").Style(small)
						m.pick(t.To, hours, 84, func() string { return strconv.Itoa(m.notify().To) }, clock, func(v string) { set("to", v) })
					})
				})
			})
			if m.host != nil { // the rest is about the screen in front of the user
				return
			}
			line()
			if !m.NoIsland {
				m.item("stay", func() {
					setting(t.Stay, t.StaySub, func() { button(t.OpenIt, nil, plain, func() { m.AllowNotices() }) })
				})
				line()
			}
			m.item("try", func() {
				setting(t.Try, t.TrySub, func() {
					button(t.TryIt, nil, plain, func() { m.Do(desk.Action{Do: desk.NoticeTest}) }).Disabled(m.locked)
				})
			})
		})
	})
}

// pick is a choice that the service keeps, and that goes back when it does not
// take it.
func (m *Model) pick(label string, of []string, width float32, now func() string, name func(string) string, choose func(string)) {
	v := ui.NewSignal(ui.Untrack(now))
	ui.Watch(func() string { m.undone.Get(); return now() }, func(x, _ string) { v.Set(x) })
	ui.Watch(m.undone.Get, func(_, _ int) { v.Set(ui.Untrack(now)) })
	ui.SelectNamed(v, of, name).Label(label).Disabled(m.locked).Style(s.Width(width)).OnChange(func() { choose(v.Peek()) })
}

// PreviewRequest handles a tray click in the read-only trial. Both nt-open
// and asking for confirmation require write access. Use only the snapshot.
func (m *Model) PreviewRequest(id string) bool {
	// A click can arrive before the first snapshot reveals the trial.
	if id == "" || (!m.locked.Peek() && m.phase.Peek() != loading) {
		m.preview.Set("") // another notification replaces the previous preview
		return false
	}
	m.Go(pageHome)
	m.preview.Set(id)
	return true
}

func (m *Model) requestDialog() {
	ui.DialogFor(m.preview, func(id string, panel ui.Element) {
		t := m.T
		panel.Label(t.ForYou).Style(s.Width(440), s.Padding(24), s.Gap(10), s.Radius(14))
		ui.Text(t.ForYou).Style(heading)
		ui.ScrollView().Style(s.MaxHeight(260), s.Padding(12, 14), s.Radius(10), s.Background(quiet)).Children(func() {
			ui.Text(func() string {
				if m.phase.Get() == loading {
					return t.Loading
				}
				for _, a := range m.snap.Get().Asks {
					if a.ID == id && !a.Left && a.Later.IsZero() {
						title := t.WantsTo(a.From)
						if a.To != "" {
							title = t.WantsToSend(a.From, a.To)
						}
						return title + "\n" + a.Text
					}
				}
				return t.Gone
			}).Style(normal).Selectable()
		})
		ui.Show(m.locked.Get, func() { ui.Text(t.ReadOnlySub).Style(small) })
		button(t.Update.Close, nil, plain, func() { m.preview.Set("") }).Focus()
	})
}
