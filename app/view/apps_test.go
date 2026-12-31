package view

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// Without Lark nothing that needs it can be switched, and each place says why.
func TestNoLark(t *testing.T) {
	b := open(t, demo.NoLark, pageHome)
	w := b.m.T
	for page, no := range map[string][]string{
		pageHome:     {w.AllLark, w.FaultTitle},
		setTrust:     {w.TrustAll},
		setDelegates: {w.GraveToo},
		setNotices:   {w.Notify.Lark},
		pageDaily:    {w.Daily.Failed, w.Apps.GoConnect},
		pagePeople:   {w.Apps.Who},
	} {
		if shelfOf(page).id != "" {
			b.turn(page)
		} else {
			b.m.Go(page)
			b.settle()
		}
		for _, x := range no {
			if b.tt.HasText(x) {
				t.Errorf("%s shows %q", page, x)
			}
		}
	}
	// Somebody can decide for the user in any app; the setting says in which.
	b.turn(setDelegates)
	b.settle()
	b.has(w.DelegateSection, w.Net.Apps["wechat"]+" · "+w.ScopeName("project", "Atlas"))
	b.m.Go(pagePeople)
	b.settle()
	// Who does what is learned from any app. Only without one it says so.
	if b.tt.HasText(w.Net.ReadAll) {
		t.Error("offers to read what only Lark has")
	}
	b.click(w.Net.MeetFrom(w.Net.Apps["wechat"]))
	b.has(w.Learn.Lead)
	b.m.Do(desk.Action{Do: desk.Learn, App: desk.Lark})
	b.settle()
	b.has(w.Net.LearnHere)
	b.click(w.Cancel)
	b.m.peopleTab.Set(0)
	b.settle()
	b.alter(func(s *desk.Snapshot) {
		s.WeChatReady, s.Apps = false, []desk.Connection{{App: desk.Lark, State: "ready"}}
		n := *s.Net
		n.People, s.Net = nil, &n
	})
	b.settle()
	b.has(w.Apps.Who)
	b.click(w.Apps.GoConnect)
	b.has(w.Fit.Lead, w.Apps.LarkOff)
	if b.tt.HasText(w.Apps.LearnOnly) || b.tt.HasExactText(w.KeepLearning) {
		t.Error("a setting for what is not connected")
	}
	b.click(w.Apps.Connect + " " + w.Net.Apps["lark"])
	b.turn(setTrust)
	b.has(w.TrustAll)
	b.m.Go(pageHome)
	b.settle()
	b.has(w.AllLark)
}

// Whoever has Lark sees one section more. An older service sends none of it,
// and everything is as before.
func TestAppSection(t *testing.T) {
	b := within(t, demo.Normal, setLinks)
	w := b.m.T
	all := func() {
		t.Helper()
		for page, text := range map[string]string{setTrust: w.TrustAll, setAI: w.DelegateSection, setNotices: w.Notify.Lark} {
			b.turn(page)
			b.has(text)
		}
	}
	all()
	b.turn(setLinks)
	if b.tt.HasText(w.Apps.LearnOnly) {
		t.Error("says that Lark is missing")
	}
	b.alter(func(s *desk.Snapshot) { s.Apps = nil })
	b.settle()
	if b.tt.HasText(w.Apps.DingTalkOff) {
		t.Error("shows apps that it knows nothing of")
	}
	all()
}

// DingTalk speaks for itself: no word and no button of Lark's.
func TestDingTalkRow(t *testing.T) {
	b := within(t, demo.Normal, setLinks)
	w := b.m.T
	b.has(w.Net.Apps["dingtalk"]+w.Apps.Beta, w.Apps.DingTalkOff)
	set := func(c desk.Connection) {
		b.alter(func(s *desk.Snapshot) { s.Apps = []desk.Connection{s.Apps[0], s.Apps[1], c} })
		b.settle()
	}
	set(desk.Connection{App: desk.DingTalk, State: "signin"})
	b.has(w.Apps.DingTalkOff, w.Apps.SignIn)
	set(desk.Connection{App: desk.DingTalk, Connected: true, State: "signin", How: "dws?"})
	b.has(w.Apps.SignedOut, w.Apps.SignIn) // the button needs no command
	for _, x := range []string{w.Apps.LarkOff, w.FaultFix[desk.LarkOffline]} {
		if b.tt.HasText(x) {
			t.Errorf("shows %q", x)
		}
	}
	if b.tt.Click(w.Apps.Connect+" "+w.Net.Apps["dingtalk"]) == nil {
		t.Error("offers to connect what is connected")
	}
	b.click(w.Apps.SignIn + " " + w.Net.Apps["dingtalk"])
	set(desk.Connection{App: desk.DingTalk, Connected: true, State: "ready"})
	b.has(w.Apps.On + " · " + w.Apps.DingTalkOn)
	// The sign-in is that of dws, which other programs may use: not ended here.
	if b.tt.Click(w.Apps.SignIn+" "+w.Net.Apps["dingtalk"]) == nil {
		t.Error("signed in, and offers to sign in")
	}
	if b.tt.HasText(w.Apps.Manage) {
		t.Errorf("signed in, and shows %q", w.Apps.Manage)
	}
}

// SHOTS=dir draws them, to look at.
func TestAppShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		scene            demo.Scene
		dark             bool
	}{
		{"nolark-home", "zh-Hans", pageHome, demo.NoLark, false}, {"nolark-chats", "zh-Hans", pageChats, demo.NoLark, false}, {"nolark-daily", "zh-Hans", pageDaily, demo.NoLark, false},
		{"nolark-people", "zh-Hans", pagePeople, demo.NoLark, false}, {"nolark-settings", "zh-Hans", setLinks, demo.NoLark, false}, {"nolark-settings-dark", "zh-Hans", setLinks, demo.NoLark, true},
		{"nolark-settings-es", "es", setLinks, demo.NoLark, false}, {"nolark-settings-ja", "ja", setLinks, demo.NoLark, false}, {"lark-settings", "zh-Hans", setLinks, demo.Normal, false}, {"empty-settings", "en", setLinks, demo.Empty, false},
	} {
		b := within(t, x.scene, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 760)
		b.tt.SetDark(x.dark)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, x.name+".png"), b.tt.Image())
	}
}

// The apps come in the order of the language, and one that nobody ranked last.
func TestAppOrder(t *testing.T) {
	b := within(t, demo.Normal, setLinks)
	for tag, want := range map[string]string{"zh-Hans": "lark wechat dingtalk slack telegram whatsapp new", "en": "slack telegram whatsapp lark wechat dingtalk new", "ja": "slack telegram whatsapp lark wechat dingtalk new", "es": "slack telegram whatsapp lark wechat dingtalk new"} {
		b.speak(tag)
		b.alter(func(x *desk.Snapshot) {
			x.Apps = []desk.Connection{{App: "new"}, {App: desk.WhatsApp}, {App: desk.Telegram}, {App: desk.Lark}, {App: "slack"}, {App: desk.DingTalk}, {App: desk.WeChat}}
		})
		var got []string
		for _, c := range b.m.listed(false) {
			got = append(got, string(c.App))
		}
		if strings.Join(got, " ") != want {
			t.Errorf("%s: %q", tag, got)
		}
	}
}

// WeChat that is closed is not ticked off, and every state has a button that
// leads on.
func TestWeChatRow(t *testing.T) {
	b := within(t, demo.Normal, setLinks)
	w := b.m.T.Apps
	name := b.m.T.Net.Apps["wechat"]
	for _, x := range []struct {
		c            desk.Connection
		text, button string
	}{
		{desk.Connection{State: "missing"}, w.WeChatOff, b.m.T.First.Install + " " + name},
		{desk.Connection{State: "signin", How: "a command"}, w.WeChatShut, w.OpenWeChat},
		{desk.Connection{Connected: true, State: "signin", How: "a command"}, w.WeChatShut, w.OpenWeChat},
		{desk.Connection{State: "unclear"}, w.WeChatUnset, w.SetUp + " " + name},
		{desk.Connection{Connected: true, State: "trouble", How: "It broke"}, "It broke", w.SetUp + " " + name},
		{desk.Connection{State: "ready"}, w.Almost, ""},
		{desk.Connection{State: "unfit"}, w.Unfit, ""},
	} {
		x.c.App = desk.WeChat
		b.alter(func(s *desk.Snapshot) { s.Apps = []desk.Connection{s.Apps[0], x.c} })
		b.settle()
		b.has(x.text)
		if b.tt.HasText("a command") {
			t.Errorf("%+v shows a command", x.c)
		}
		if x.c.State == "unfit" {
			for _, no := range []string{b.m.T.First.Install, w.SetUp, w.Again, w.See} {
				if _, ok := b.tt.AccessNamed(no + " " + name); ok {
					t.Errorf("offers %q where it cannot work", no)
				}
			}
		}
		if x.button != "" {
			if at, ok := b.tt.AccessNamed(x.button); !ok || at.Disabled {
				t.Errorf("%+v has no %q", x.c, x.button)
			}
		}
	}
	b.alter(func(s *desk.Snapshot) {
		s.Apps = []desk.Connection{s.Apps[0], {App: desk.WeChat, Connected: true, State: "signin"}}
	})
	b.settle()
	b.click(w.OpenWeChat)
	b.settle()
	if b.tt.HasText(w.WeChatShut) {
		t.Error("the button does nothing")
	}
}

// Lark is connected in a window too, and signed in to again. The page to agree
// on is there as a link and as a code at once.
func TestLarkRow(t *testing.T) {
	b := within(t, demo.Normal, setLinks)
	w := b.m.T
	name := w.Net.Apps["lark"]
	opened := ""
	old := openPage
	openPage = func(url string) { opened = url }
	t.Cleanup(func() { openPage = old })
	b.m.svc = oneStep{b.m.svc, desk.Joined{Next: "scan", Text: "agree there", QR: "https://example.com/a", Link: &desk.Link{URL: "https://example.com/a", Label: "to the page"}}}
	for _, x := range []struct {
		c     desk.Connection
		press string
	}{
		{desk.Connection{App: desk.Lark, State: "missing"}, w.Apps.Connect},
		{desk.Connection{App: desk.Lark, State: "signin", How: "run this"}, w.Apps.SignIn},
		{desk.Connection{App: desk.Lark, Connected: true, State: "signin", How: "run this"}, w.Apps.SignIn},
	} {
		b.alter(func(s *desk.Snapshot) { s.Apps = []desk.Connection{x.c} })
		b.settle()
		if b.tt.HasText("run this") {
			t.Error("shows a command")
		}
		b.click(x.press + " " + name)
		b.settle()
		b.has("agree there", "to the page")
		opened = ""
		b.click("to the page")
		if opened != "https://example.com/a" {
			t.Errorf("opened %q", opened)
		}
		b.m.steps.Set(nil)
		b.settle()
	}
	b.alter(func(s *desk.Snapshot) { s.Apps = []desk.Connection{{App: desk.Lark, Connected: true, State: "ready"}} })
	b.settle()
	for _, x := range []string{w.Apps.Connect, w.Apps.SignIn, w.Apps.Manage} {
		if b.tt.Click(x+" "+name) == nil {
			t.Errorf("connected, and offers %q", x)
		}
	}
}
