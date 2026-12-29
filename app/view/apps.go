package view

import (
	"slices"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

var appsGuide = map[desk.App]string{
	desk.Lark: "https://github.com/leeguooooo/shikigami/blob/main/docs/oncall.md", desk.WeChat: "https://github.com/leeguooooo/shikigami/blob/main/docs/oncall.md",
	desk.DingTalk: "https://github.com/leeguooooo/shikigami/blob/main/docs/platforms.md",
}

// noLark tells that Lark was never connected here.
func (m *Model) noLark() bool { return m.snap.Get().NoLark() }

// appSection has the chat apps, with what is next for one that is not
// connected.
func (m *Model) appSection() {
	t := m.T.Apps
	ui.Show(func() bool { return m.snap.Get().Apps != nil }, func() {
		section(t.Title, func() {
			m.appRows(nil)
		})
	})
}

// listed is the chat apps in the order of the user's language.
func (m *Model) listed() []desk.Connection {
	place := func(c desk.Connection) int {
		if i := slices.Index(m.T.Apps.Order, c.App); i >= 0 {
			return i
		}
		return len(m.T.Apps.Order)
	}
	return slices.SortedStableFunc(slices.Values(m.snap.Get().Apps), func(a, b desk.Connection) int { return place(a) - place(b) })
}

// risk is what somebody has to know before they try WeChat. It is told when
// they ask for WeChat, since most of them will not.
type risk struct{ asked, known *ui.Signal[bool] }

// appRows are the chat apps. With a risk, the guide to WeChat opens only once
// the user said that they know it.
func (m *Model) appRows(r *risk) {
	ui.For(m.listed, func(c desk.Connection) string { return string(c.App) }, func(c desk.Connection) {
		between(func() bool { l := m.listed(); return len(l) == 0 || l[0].App == c.App })
		m.appRow(c.App, r)
	})
}

// appName is what the user calls it, with a word for one that is new.
func (m *Model) appName(app desk.App) string {
	if app == desk.DingTalk {
		return m.T.Net.Apps[string(app)] + m.T.Apps.Beta
	}
	return m.T.Net.Apps[string(app)]
}

func (m *Model) appRow(app desk.App, r *risk) {
	t := m.T.Apps
	now := func() desk.Connection {
		return find(m.snap.Get().Apps, func(c desk.Connection) bool { return c.App == app })
	}
	about := func() string {
		c, x := now(), m.snap.Get()
		switch {
		case c.Connected && c.State == "signin":
			if app != desk.Lark && c.How != "" {
				return c.How
			}
			return t.SignedOut
		case c.Connected && c.State == "trouble":
			return c.How
		case c.Connected && (app == desk.Lark && x.All || app == desk.WeChat && x.WeChatAll):
			return t.OnAll
		case c.Connected:
			n := 0
			for _, k := range x.Chats {
				if k.App == app && k.State == desk.Covered {
					n++
				}
			}
			on := t.OnN(n)
			if n == 0 {
				on = t.On
			}
			if app == desk.DingTalk {
				return dotted(on, t.DingTalkOn)
			}
			return on
		case c.How != "" && (app != desk.Lark || c.State != "signin"): // the button signs in, no command is needed
			return c.How
		case c.State == "unclear":
			return t.Unclear
		case app == desk.WeChat:
			return t.WeChatOff
		case app == desk.DingTalk:
			return t.DingTalkOff
		}
		return t.LarkOff
	}
	do := func(v desk.Verb) func() { return func() { m.Do(desk.Action{Do: v, App: app}) } }
	ui.Row().Style(row, s.Gap(12)).Children(func() {
		ui.DynamicOn(func() string {
			if c := now(); c.Connected && c.State == "trouble" {
				return "trouble"
			} else if c.Connected {
				return "on"
			}
			return ""
		}, func(k string) {
			switch k {
			case "trouble":
				glyph(icons.CircleAlert, toneWait, 32)
			case "on":
				glyph(icons.Check, toneGood, 32)
			default:
				glyph(icons.Plus, toneQuiet, 32)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(m.appName(app)).Style(strong)
			ui.Text(about).Style(small)
		})
		ui.DynamicOn(func() string {
			c := now()
			switch {
			case c.Connected && c.State != "signin" && c.State != "trouble":
				return ""
			case c.Connected && app == desk.Lark:
				return "retry"
			case app == desk.Lark && c.State == "missing":
				return "install"
			case c.State == "missing" || c.State == "approval":
				return "see"
			case app == desk.Lark && c.State == "signin":
				return "signin"
			case app == desk.Lark && c.State == "ready":
				return "connect"
			}
			return "again"
		}, func(k string) {
			label := m.T.Net.Apps[string(app)]
			switch k {
			case "retry":
				button(t.SignIn, nil, primary, do(desk.Retry)).Label(t.SignIn + " " + label).Disabled(m.locked)
			case "see":
				button(t.See, icons.ExternalLink, plain, func() {
					if r != nil && app == desk.WeChat && !r.known.Peek() {
						r.asked.Set(true)
						return
					}
					openGuide(app)
				}).Label(t.See + " " + label).
					Disabled(func() bool { return r != nil && app == desk.WeChat && r.asked.Get() && !r.known.Get() })
			case "install":
				button(m.T.First.Install, nil, primary, do(desk.Connect)).Label(m.T.First.Install + " " + label).Disabled(m.locked)
			case "signin":
				button(t.SignIn, nil, primary, do(desk.Connect)).Label(t.SignIn + " " + label).Disabled(m.locked)
			case "connect":
				button(t.Connect, nil, primary, do(desk.Connect)).Label(t.Connect + " " + label).Disabled(m.locked)
			case "again":
				button(t.Again, nil, plain, do(desk.Connect)).Label(t.Again + " " + label).Disabled(m.locked)
			}
		})
	})
}

// openGuide is replaced in tests.
var openGuide = func(app desk.App) { _ = mygo.Shell.OpenExternal(appsGuide[app]) }

// needsLark says in the place of something that it works only with Lark: it is
// not empty, and nothing is broken.
func (m *Model) needsLark(title, sub string) {
	ui.Row().Style(card, s.Padding(16, 18), s.Gap(14), s.Align(s.Center), s.Wrap(true)).Children(func() {
		glyph(icons.MessagesSquare, toneAccent, 40)
		ui.Column().Style(s.Grow(1), s.Basis(300), s.MinWidth(0), s.Gap(2)).Children(func() {
			ui.Text(title).Style(heading)
			ui.Text(sub).Style(small)
		})
		if !onPhone { // it is connected on the Mac
			button(m.T.Apps.GoConnect, nil, plain, func() { m.Go(pageSettings) })
		}
	})
}
