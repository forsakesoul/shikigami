package view

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// What the user allowed is in the settings, and can be taken back there.
func TestAllowed(t *testing.T) {
	b := within(t, demo.Normal, setTrust)
	b.tt = ui.NewTester(b.m.Main, 1080, 4800)
	b.settle()
	w := b.m.T.Allowed
	if b.tt.HasText(w.Title) || b.tt.HasText(w.Plugins) || b.tt.HasText(w.Except) { // an older shikigami
		t.Fatal("shown without a word from the service")
	}
	b.d.Allow("c2", "对账脚本", "改测试环境", "net.md#VPN", "只报结论")
	b.settle()
	b.has(w.Title, w.Except)
	b.turn(setAllowed)
	b.has(w.Title, w.Mandate, "改测试环境", w.Reads, w.Note("net.md#VPN"), w.NoteTo(""), w.Inbound, w.Plugins, "crew", w.Changed)
	for _, x := range []string{w.Mandate, w.Reads, w.Note("net.md#VPN"), w.Inbound} {
		b.click(w.End + " " + x)
		b.settle()
		if b.tt.HasText(x) {
			t.Errorf("%s is still there", x)
		}
	}
	b.has(w.None)
	b.click(w.Drop + " crew")
	b.settle()
	b.has("crew") // asked first
	b.click(b.m.T.Ask[desk.DropPlugin].Yes)
	b.settle()
	if len(b.m.snap.Peek().Plugins) != 1 {
		t.Error("not removed")
	}
	b.turn(setExcept)
	b.click(w.Include("对账脚本"))
	b.settle()
	b.click(b.m.T.Ask[desk.Include].Yes)
	b.settle()
	b.turn(setTrust)
	if b.tt.HasText(w.Except) {
		t.Error("still left out")
	}
}

// A chat that a session follows says what wakes the session, who set that, and
// what the session is told.
func TestFollowRules(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	id := ""
	for _, c := range b.m.snap.Peek().Chats {
		if c.Followed {
			id = c.ID
			break
		}
	}
	w := b.m.T.Allowed
	b.tt = ui.NewTester(b.m.Main, 1080, 1800)
	b.settle()
	b.d.Allow(id, "对账脚本", "改测试环境", "net.md", "只报结论")
	b.settle()
	b.tune(id)
	b.has(w.Wakes, w.Keep, w.Acks, w.Results(5), w.Trusted, w.Told, "只报结论", b.m.T.Origin.By("对账脚本"), b.m.T.Origin.User, b.m.T.Origin.Unknown)
	told := func() bool { return strings.Contains(strings.Join(b.tt.Texts(), "\n"), "party read") }
	if told() {
		t.Error("the note is open from the start")
	}
	b.click(w.Show + " " + w.Told)
	b.settle()
	if !told() {
		t.Error("the note does not show")
	}
	b.click(b.m.T.Origin.Back)
	b.settle()
	if f := b.m.chatOf(id).Follow; f.Acks || f.Results != 5 {
		t.Errorf("%+v", f)
	}
	for _, x := range []string{w.Results(5), w.Trusted} {
		b.click(w.Plain + " " + x)
		b.settle()
	}
	if f := b.m.chatOf(id).Follow; f.Results != 0 || f.Trusted {
		t.Errorf("%+v", f)
	}
}

func TestAllowedShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		dark             bool
	}{{"allowed-set", "zh-Hans", setAllowed, false}, {"allowed-set-dark", "zh-Hans", setAllowed, true}, {"allowed-set-es", "es", setAllowed, false}, {"allowed-chat", "zh-Hans", pageChats, false}, {"allowed-chat-en", "en", pageChats, false}} {
		b := within(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		h := float32(3400)
		if x.page == pageChats {
			h = 1300
		}
		b.tt = ui.NewTester(b.m.Main, 1080, h)
		b.tt.SetDark(x.dark)
		b.settle()
		id := ""
		for _, c := range b.m.snap.Peek().Chats {
			if c.Followed {
				id = c.ID
				break
			}
		}
		zh := x.lang == "zh-Hans"
		who, job, wish := "Payments", "Change the test environment", "Results only"
		if zh {
			who, job, wish = "对账脚本", "改测试环境的配置，跑通对账", "只报结论，别聊价格"
		}
		b.d.Allow(id, who, job, "net.md#VPN", wish)
		b.settle()
		if x.page == pageChats {
			b.tune(id)
			b.click(b.m.T.Allowed.Show + " " + b.m.T.Allowed.Told)
			b.tt.Advance(time.Second)
		}
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
