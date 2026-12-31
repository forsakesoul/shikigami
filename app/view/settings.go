package view

import (
	"strings"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// pair is a switch's two actions.
func (m *Model) pair(on, off desk.Verb, app desk.App) func(bool) {
	return func(v bool) {
		if v {
			m.Do(desk.Action{Do: on, App: app})
		} else {
			m.Do(desk.Action{Do: off, App: app})
		}
	}
}

// settings are sorted in groups, see shelves.go. madeOn says which page shows.
func (m *Model) settings() {
	if !m.narrow() {
		// The first page tells of all of them what is wrong there.
		m.reread()
		if m.host == nil {
			m.LookPermits()
			ui.OnCleanup(func() { m.Permits.Set(nil) })
		}
		if ui.Untrack(m.past.Get).PutAway == nil {
			m.remember(0)
		}
	}
	ui.DynamicOn(m.madeOn.Get, func(at string) {
		switch what, place, _ := strings.Cut(at, ":"); what {
		case madeRules:
			m.rulesPage(place)
			return
		case madeShelf:
			if x := shelfOf(place); x.id != "" {
				under(x.name(m.T), m.T.Made.Back, func() { m.goUp(x.id) })
				sheet(func() { x.draw(m) })
				return
			}
			at = ""
		}
		switch at {
		case "":
			m.settingsHome()
		case madeAll:
			m.madePage()
		case madeInside:
			m.inside()
		default:
			m.licence(at)
		}
	})
}

// markSection is how an AI writes for the user: told apart by a mark, or as the
// user themselves, each with what others see then.
func (m *Model) markSection() {
	t := m.T.Net
	plate(func() {
		type seen struct {
			on     bool
			undone int
		}
		now := func() seen { x := m.snap.Get().Marks; return seen{x != nil && x.On, m.undone.Get()} }
		v := ui.NewSignal(ui.Untrack(now).on)
		ui.Watch(now, func(x, _ seen) { v.Set(x.on) })
		ui.RadioGroup(func() {
			for _, way := range []struct {
				on              bool
				name, what, egs string
			}{{true, t.MarkOn, t.MarkOnSub, t.MarkWord + t.MarkOnEg}, {false, t.MarkOff, t.MarkOffSub, t.MarkOffEg}} {
				ui.Column().Style(s.Padding(12, 16), s.Gap(8)).Children(func() {
					ui.Radio(v, way.on, way.name).Disabled(m.locked).OnChange(func() {
						m.note(desk.Action{Do: desk.NoteMark, Tag: "all", Text: map[bool]string{true: "on", false: "off"}[way.on]})
					})
					ui.Text(way.what).Style(small)
					ui.Text(way.egs).Style(normal, s.Padding(8, 12), s.Background(quiet), s.Radius(12), s.AlignSelf(s.Start))
				})
			}
		}).Label(t.MarkTitle)
		line()
		ui.Text(t.MarkSub).Style(small, s.Padding(12, 16))
	})
}

func (m *Model) aboutSection() {
	t, at := m.T, m.snap.Get
	plate(func() {
		fact := func(id, name string, value func() string) {
			m.item(id, func() {
				ui.Row().Style(row).Children(func() {
					ui.Text(name).Style(strong, s.Grow(1))
					ui.Text(value).Style(normal, digits, s.TextColor(s.Palette.TextMuted)).Selectable()
				})
			})
		}
		if m.Updater == nil {
			if m.AppVersion != "" {
				fact("app version", t.AppVersion, func() string { return m.AppVersion })
				line()
			}
			fact("version", t.Version, func() string { return at().Version })
			line()
		}
		fact("running", t.Running, func() string {
			if at().Started.IsZero() {
				return "—"
			}
			return t.Since(at().Started)
		})
		line()
		fact("health", t.Health, func() string {
			if at().Healthy < 0 {
				return "—"
			}
			return i18n.FormatNumber(t.Locale, at().Healthy, i18n.NumberOptions{Percent: true, MinFractionDigits: 1, MaxFractionDigits: 1})
		})
		line()
		m.item("made", func() {
			setting(t.Made.Title, t.Made.Sub, func() { button(t.Made.See, nil, plain, m.madeWith).Label(t.Made.Title) })
		})
		line()
		m.item("privacy", func() {
			ui.Row().Style(row).Children(func() {
				ui.Text(t.Privacy).Style(strong, s.Grow(1))
				button(t.ReadIt, icons.ExternalLink, plain, func() { m.website("privacy/") }).Label(t.Privacy)
			})
		})
		if !m.narrow() {
			m.countSetting()
		}
	})
}

// website opens a page of the website in the language of the app.
func (m *Model) website(page string) {
	at := "https://shikigami.leeguoo.com/"
	if m.T.Locale != "zh-Hans" {
		at += "en/"
	}
	if err := mygo.Shell.OpenExternal(at + page); err != nil {
		m.fail(err)
	}
}

// trustedPage is whom the user trusts one by one.
func (m *Model) trustedPage() {
	t := m.T
	of := func() []desk.Trusted { return m.snap.Get().Trusts }
	ui.Column().Style(card, s.Padding(12, 16), s.Gap(8)).Children(func() {
		ui.Row().Style(s.Wrap(true), s.Gap(8)).Children(func() {
			ui.For(of, func(x desk.Trusted) string { return x.ID }, func(x desk.Trusted) {
				ui.Row().Style(s.Gap(6), s.Height(30), s.Padding(0, 2, 0, 5), s.Radius(15), s.Background(quiet), s.NoShrink(true)).Children(func() {
					m.portrait(map[bool]string{true: "chat:" + x.ID, false: keyOf(desk.Contact{ID: x.ID, App: x.App})}[x.Group], x.Name, x.Group, 20)
					ui.Text(x.Name).Style(s.FontSize(12), s.NoWrap(true))
					iconButton(icons.X, t.Remove+" "+x.Name, func() { m.Do(desk.Action{Do: desk.Distrust, ID: x.ID, App: x.App, Name: x.Name}) }).Disabled(m.locked).
						Style(s.Width(24), s.Height(24), s.Radius(12))
				})
			})
			ui.Show(func() bool { return len(of()) == 0 }, func() { ui.Text(t.NobodyTrusted).Style(small) })
		})
	})
}
