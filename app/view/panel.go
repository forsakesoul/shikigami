package view

import (
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/icons"
)

// Panel is what hangs from the menu bar: how things are, the switch for all
// of it, and what waits. Agreeing takes the main window, where the whole
// request shows.
func (m *Model) Panel(open func(), quit func()) func() {
	return func() {
		c := ui.Current()
		c.SetThemes(themes())
		c.Root().Style(s.Background(s.Transparent))
		ui.DynamicOn(m.spoken.Get, func(string) { m.panel(open, quit) })
	}
}

func (m *Model) panel(open func(), quit func()) {
	t := m.T
	// Opaque: the flyout is transparent and paints its own background in the
	// appearance chosen in the app.
	ui.Column().Style(s.Width(s.Fill), s.Height(s.Fill), s.Background(s.Palette.Background)).Children(func() {
		ui.DynamicOn(m.phase.Get, func(p phase) {
			switch p {
			case loading:
				ui.Row().Style(s.Padding(20), s.Gap(10)).Children(func() {
					ui.Spinner()
					ui.Text(t.Loading).Style(normal)
				})
			case failed:
				ui.Row().Style(s.Padding(16), s.Gap(12)).Children(func() {
					glyph(icons.Unplug, toneBad, 36)
					ui.Text(func() string { return t.Failures[m.fault.Get()].Title }).Style(strong, s.Grow(1))
					button(t.OpenApp, nil, plain, open)
				})
			default:
				m.panelBody(open)
			}
		})
		ui.Show(func() bool { return m.Glance().Newer != "" }, func() {
			ui.Box().Style(s.Padding(0, 6, 12, 6), s.NoShrink(true)).Children(m.newer)
		})
		line()
		ui.Row().Style(s.Padding(6, 8), s.NoShrink(true)).Children(func() {
			button(t.OpenApp, nil, bare, open)
			ui.Spacer()
			// The system's menu: one drawn here would not fit the panel.
			iconButton(icons.Globe, t.Tongue(), func() {}).Menu(m.tongueMenu)
			iconButton(icons.Settings, t.Settings, func() { m.Go(pageSettings); open() })
			button(t.Quit, nil, bare, quit)
		})
	})
}

func (m *Model) panelBody(open func()) {
	t := m.T
	ui.Row().Style(s.Padding(16, 16, 12, 16), s.Gap(12), s.NoShrink(true)).Children(func() {
		m.face(36)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(func() string { return m.mood().title }).Style(heading)
			ui.Text(func() string { return m.mood().sub }).Style(small)
		})
	})
	ui.Box().Style(s.Padding(0, 16, 16, 16), s.NoShrink(true)).Children(func() {
		ui.DynamicOn(func() string {
			x := m.snap.Get()
			if bad := m.trouble(); bad != nil {
				return "broken"
			}
			if x.Paused {
				return "paused"
			}
			return ""
		}, func(k string) {
			var b ui.Element
			switch k {
			case "":
				b = button(t.PauseAll, icons.Pause, plain, m.Toggle)
			case "paused":
				b = button(t.ResumeAll, icons.Play, primary, m.Toggle)
			default:
				b = m.mends(open)
			}
			b.Style(s.Width(s.Fill), s.Height(34)).Disabled(m.locked)
		})
	})
	ui.Show(func() bool { return m.waiting() > 0 }, func() {
		line()
		ui.Column().Style(s.Padding(10, 8), s.Gap(2)).Children(func() {
			ui.Box().Style(s.Padding(0, 8, 4, 8)).Children(func() { caption(t.ForYou) })
			ui.For(m.firstWaiting, func(w waitLine) string { return w.key + w.text }, func(w waitLine) {
				ui.ButtonBase().Label(w.from+" "+w.text).Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Gap(10), s.Padding(8), s.Radius(8),
					s.Hover(s.Background(quiet)), s.FocusVisible(s.Background(quiet))).
					OnClick(func() { m.Go(pageHome); open() }).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Row().Style(s.Gap(6)).Children(func() {
							ui.Text(w.from).Style(strong, oneLine)
							ui.Text(m.ago(w.at)).Style(small, s.NoWrap(true))
						})
						ui.Text(w.text).Style(small, oneLine)
					})
					ui.Icon(icons.ChevronRight).Style(s.Width(15), s.Height(15), s.TextColor(s.Palette.TextMuted), s.NoShrink(true))
				})
			})
		})
	})
}

// waitLine is a line of what waits for the user.
type waitLine struct {
	key, from, text string
	at              time.Time
}

// firstWaiting is the first three of what m.waiting counts, in the order of the
// Overview.
func (m *Model) firstWaiting() (out []waitLine) {
	x := m.snap.Get()
	first := func(text string) string { l, _, _ := strings.Cut(text, "\n"); return l }
	for _, b := range slices.Concat(x.Blocked, x.Awaits) {
		out = append(out, waitLine{b.ID, b.Name, first(b.Text), b.At})
	}
	for _, a := range due(x.Asks) {
		out = append(out, waitLine{a.ID, a.From, first(a.Text), a.At})
	}
	return out[:min(3, len(out))]
}
