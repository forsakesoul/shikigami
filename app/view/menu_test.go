package view

import (
	"slices"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The sidebar, the menus and the search have the same pages in the same order.
func TestPlaces(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	ids := func() (out []string) {
		for _, p := range b.m.Places() {
			out = append(out, p.ID)
		}
		return out
	}
	all := []string{pageHome, pageAssist, pageChats, pageSessions, pagePeople, pageDaily, pageTodos, pageDates, pageMemory, pageTools, pageMail, pageDouyin, pageSettings}
	if got := ids(); !slices.Equal(got, all) {
		t.Errorf("shows %q", got)
	}
	seen, last := map[ui.Key]string{}, 0
	for _, p := range b.m.places() {
		if was := seen[p.Key]; p.Key != 0 && was != "" {
			t.Errorf("%s and %s have the same key", was, p.ID)
		}
		seen[p.Key] = p.ID
		if p.Group < last {
			t.Errorf("%s stands in a group before the one above it", p.ID)
		}
		last = p.Group
	}
	// What is not connected takes no room, and the search does not name it either.
	b.alter(func(x *desk.Snapshot) { x.Douyin.Accounts, x.Douyin.Adding, x.Mail, x.Tools = nil, nil, nil, nil })
	if got := ids(); !slices.Equal(got, []string{pageHome, pageAssist, pageChats, pageSessions, pagePeople, pageDaily, pageDates, pageMemory, pageSettings}) {
		t.Errorf("without them it shows %q", got)
	}
	b.m.Go(pageSessions) // the Overview has a switch for it
	b.settle()
	if b.tt.HasText(b.m.T.Douyin.Name) || b.tt.HasText(b.m.T.Tools.Title) {
		t.Errorf("the sidebar shows %q", b.tt.Texts())
	}
	b.m.Find()
	b.settle()
	b.tt.Type("抖") // the list is longer than what shows of it
	b.settle()
	if b.tt.HasText(b.m.T.Douyin.Name) {
		t.Error("the search names what is not connected")
	}
}

// Whatever app cannot be read, the same is said everywhere, and one step mends
// it: no command to type.
func TestTrouble(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageHome)
		b.speak(tag)
		w := b.m.T
		chat := func(app desk.App) desk.Chat {
			return desk.Chat{ID: "x-" + string(app), Name: "x", App: app, State: desk.Covered}
		}
		for _, app := range []desk.App{desk.WeChat, desk.DingTalk, desk.Slack, desk.Telegram, desk.WhatsApp} {
			name := w.Net.Apps[string(app)]
			signin, again := w.Menu.SignIn(name), w.Apps.Again
			if app == desk.WeChat {
				signin, again = w.Apps.OpenWeChat, w.Apps.SetUp
			}
			set := func(state string, covered bool) {
				b.alter(func(x *desk.Snapshot) {
					x.Apps = []desk.Connection{{App: desk.Lark, Connected: true, State: "ready"}, {App: app, Connected: true, State: state, How: "run this --now"}}
					x.Chats = []desk.Chat{chat(desk.Lark)}
					if covered {
						x.Chats = append(x.Chats, chat(app))
					}
				})
			}
			set("signin", false)
			if g := b.m.Glance(); g.Trouble {
				t.Errorf("%s: %s is in trouble with nobody covered there", tag, app)
			}
			set("signin", true)
			g := b.m.Glance()
			if !g.Trouble || g.Title != w.Menu.Unread(name) || g.Fix != signin {
				t.Errorf("%s: %s: %+v", tag, app, g)
			}
			b.has(g.Title, g.Sub, g.Fix)
			if b.tt.HasText("run this --now") {
				t.Errorf("%s: %s: a command is shown", tag, app)
			}
			opened := 0
			b.m.Mend(func() { opened++ })
			b.settle()
			if slices.Contains(windowed, app) {
				if opened != 1 || b.m.steps.Peek() == nil {
					t.Errorf("%s: %s: no window leads through it", tag, app)
				}
				b.m.steps.Set(nil)
				b.settle()
			} else if g := b.m.Glance(); opened != 0 || g.Trouble {
				t.Errorf("%s: %s: opened %d, %+v", tag, app, opened, g)
			}
			set("trouble", true)
			if g := b.m.Glance(); !g.Trouble || g.Sub != "run this --now" || g.Fix != again {
				t.Errorf("%s: %s: %+v", tag, app, g)
			}
			b.alter(func(x *desk.Snapshot) { x.Paused = true })
			if g := b.m.Glance(); g.Trouble || g.Title != w.PausedAll {
				t.Errorf("%s: %s: paused, and yet %+v", tag, app, g)
			}
			b.alter(func(x *desk.Snapshot) { x.Paused = false })
		}
	}
}

func TestMendLark(t *testing.T) {
	b := open(t, demo.Offline, pageHome)
	if g := b.m.Glance(); !g.Trouble || g.Title != "读不到飞书" || g.Fix != "重新登录飞书" {
		t.Fatalf("%+v", g)
	}
	opened := 0
	b.m.Mend(func() { opened++ })
	b.settle()
	if j := b.m.steps.Peek(); opened != 1 || j == nil || j.app != desk.Lark {
		t.Fatalf("opened %d, and no window leads through it", opened)
	}
	b.m.steps.Set(nil)
	b.m.Do(desk.Action{Do: desk.Retry})
	b.settle()
	if g := b.m.Glance(); g.Trouble {
		t.Errorf("%+v", g)
	}
}

// Without a network nobody is told that the sign-in ran out (#724).
func TestLarkAway(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.Offline, pageHome)
		b.speak(tag)
		b.alter(func(x *desk.Snapshot) {
			x.Apps = []desk.Connection{{App: desk.Lark, Connected: true, State: "trouble", How: "no network here"}}
		})
		w := b.m.T
		if g := b.m.Glance(); !g.Trouble || g.Title != w.Menu.Unread(w.Net.Apps["lark"]) || g.Sub != "no network here" || g.Fix != w.Apps.Again {
			t.Errorf("%s: %+v", tag, g)
		}
		b.m.Go(pageSettings)
		b.settle()
		if b.tt.HasText(w.Apps.SignedOut) || b.tt.HasText(w.FaultFix[desk.LarkOffline]) || b.tt.HasText(w.Net.Troubles["lark"]) {
			t.Errorf("%s: it asks for a sign-in: %q", tag, b.tt.Texts())
		}
		opened := 0
		b.m.Mend(func() { opened++ })
		b.settle()
		if opened != 0 || b.m.steps.Peek() != nil {
			t.Errorf("%s: it leads to a sign-in", tag)
		}
	}
}

func TestPanelSettings(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	opened := 0
	b.tt = ui.NewTester(b.m.Panel(func() { opened++ }, func() {}), 320, 560)
	b.settle()
	b.click(b.m.T.Settings)
	if opened != 1 || b.m.Page() != pageSettings {
		t.Errorf("opened %d, on %s", opened, b.m.Page())
	}
}
