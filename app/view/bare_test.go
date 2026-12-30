package view

import (
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

var codexItem = desk.Extra{ID: "codex", Title: "Codex", MB: 140, On: true, Line: "替你写回复的 AI，OpenAI 出的", Note: "这台电脑上还没有能用的 AI。装好后要登录 ChatGPT 账号", State: "missing"}

func withoutAI(x *desk.Snapshot) {
	x.AI = &desk.AI{}
	x.Extras = &desk.Extras{Looked: true, Items: []desk.Extra{{ID: "rex", Title: "Rex", On: true, State: "missing"}, codexItem}}
}

// Without an AI the overview says that nothing can be written, and leads to
// where one is installed: that one, and nothing else that is recommended.
func TestMissingAI(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.NoLark, pageHome)
		b.speak(tag)
		w := b.m.T.AI
		if b.tt.HasText(w.Missing) {
			t.Error(tag, "says so although there is one")
		}
		b.alter(withoutAI)
		b.has(w.Missing, w.NoReplies+b.m.T.Space+w.MissingSub)
		b.click(w.HowTo)
		if b.m.page.Peek() != pageSettings {
			t.Fatal(tag, b.m.page.Peek())
		}
		b.alter(withoutAI)
		b.has(w.Others, codexItem.Note)
		if got := left(newTicks(), b.m.firstAI()); got != "codex" {
			t.Error(tag, got)
		}
	}
	// One that is not signed in is another matter, and so is a paused service.
	b := open(t, demo.NoLark, pageHome)
	w := b.m.T.AI
	b.alter(func(x *desk.Snapshot) {
		x.AI = &desk.AI{On: "codex", Name: "Codex", Found: []desk.FoundAI{{ID: "codex", Name: "Codex", Why: "signin"}}}
	})
	b.has(w.Missing, w.NoReplies+w.Lack("signin", "Codex", ""))
	b.alter(func(x *desk.Snapshot) { x.Paused = true })
	b.has(b.m.T.PausedAll)
	// Nor does it stand before the chat app that is missing.
	b.alter(func(x *desk.Snapshot) {
		x.Paused, x.Apps = false, []desk.Connection{{App: desk.WeChat, State: "missing"}}
	})
	if b.tt.HasText(w.Missing) {
		t.Error("asks for an AI before there is a chat")
	}
}

// An allowance that is used up is not an AI that is missing.
func TestQuotaIsNotMissing(t *testing.T) {
	b := open(t, demo.NoLark, pageHome)
	stuck := func(ago time.Duration) {
		b.alter(func(x *desk.Snapshot) {
			x.Chats = []desk.Chat{{ID: "q", Name: "Q", App: desk.WeChat, State: desk.Stuck, Reason: desk.ReasonQuota, Last: b.m.now.Peek().Add(-ago)}}
		})
	}
	stuck(time.Minute)
	b.has(b.m.ai(b.m.T.Net.Troubles["quota"]), b.m.T.AI.QuotaSub(1))
	if b.tt.HasText(b.m.T.AI.Missing) {
		t.Error("says that there is none")
	}
	stuck(24 * time.Hour)
	if b.tt.HasText(b.m.T.AI.QuotaSub(1)) {
		t.Error("still said a day later")
	}
}

// The last step does not say that all is done where nothing can be written.
func TestDoneWithoutAI(t *testing.T) {
	b := open(t, demo.NoLark, pageHome)
	w := b.m.T
	b.alter(func(x *desk.Snapshot) { x.First = "done" })
	b.has(w.First.Done)
	b.alter(withoutAI)
	b.has(w.AI.Missing)
	if b.tt.HasText(w.First.Done) {
		t.Error("says that all is done")
	}
	b.m.step("ai")() // which looks for one, so that it is taken away only then
	b.settle()
	b.alter(withoutAI)
	b.has(w.AI.None, w.AI.Others, "Codex")
}

// Going on without Rex in the first use is a no.
func TestSkipRex(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	b.click(b.m.T.First.Start)
	b.settle()
	b.click(b.m.T.First.Skip)
	b.settle()
	if x := b.m.rexItem(); !x.Declined || b.m.snap.Peek().First != "app" {
		t.Error(x, b.m.snap.Peek().First)
	}
}

// Somebody who only chats has no session, no company and no fans.
func TestOnlyWeChat(t *testing.T) {
	b := open(t, demo.Empty, pageHome)
	has := func(page string) bool {
		return slices.ContainsFunc(b.m.Places(), func(p Place) bool { return p.ID == page })
	}
	if has(pageSessions) {
		t.Error("a page for sessions that never were")
	}
	b.m.Go(pageSessions) // the search still leads there
	b.settle()
	if !has(pageSessions) {
		t.Error("not where the user is")
	}
	b = open(t, demo.NoLark, pagePeople)
	if !has(pageSessions) {
		t.Error("no way to the sessions there are")
	}
	n := b.m.T.Net
	b.alter(func(x *desk.Snapshot) {
		x.Douyin.Accounts, x.WeCom = nil, nil
		x.Apps = []desk.Connection{{App: desk.Lark, State: "missing"}, {App: desk.WeChat, Connected: true, State: "ready"}}
		net := *x.Net
		net.Me = nil
		net.People = slices.DeleteFunc(slices.Clone(net.People), func(k desk.Known) bool { return k.In(desk.Work) || k.In(desk.Fans) })
		x.Net = &net
	})
	for _, x := range []string{n.Org, n.Fans, n.Parts["title"], n.Parts["boss"], n.Parts["office"]} {
		if b.tt.HasExactText(x) {
			t.Errorf("shows %q", x)
		}
	}
	b.click(n.Sessions)
	if b.m.peopleTab.Peek() != 3 {
		t.Error("the tab leads to", b.m.peopleTab.Peek())
	}
	b.alter(func(x *desk.Snapshot) { x.Apps = append(x.Apps, desk.Connection{App: desk.DingTalk, Connected: true}) })
	b.has(n.Org)
	if b.m.peopleTab.Peek() != 3 {
		t.Error("another tab after a change:", b.m.peopleTab.Peek())
	}
}

// SHOTS=dir draws them, to look at.
func TestBareShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct{ name, lang, page, first string }{
		{"home", "zh-Hans", pageHome, ""}, {"home-en", "en", pageHome, ""}, {"home-es", "es", pageHome, ""}, {"home-ja", "ja", pageHome, ""},
		{"settings", "zh-Hans", pageSettings, ""}, {"people", "zh-Hans", pagePeople, ""}, {"ai", "zh-Hans", pageHome, "ai"}, {"ai-es", "es", pageHome, "ai"}, {"done", "zh-Hans", pageHome, "done"},
	} {
		b := open(t, demo.NoLark, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.m.step(x.first)()
		b.settle()
		high := float32(860)
		if x.page == pageSettings {
			high = 2000
		}
		b.tt = ui.NewTester(b.m.Main, 1080, high)
		b.settle()
		b.alter(func(s *desk.Snapshot) {
			withoutAI(s)
			s.Douyin.Accounts, s.WeCom, s.Learning = nil, nil, desk.Learning{}
			s.Extras.Items[0].Declined = true
			net := *s.Net
			net.Me = nil
			net.People = slices.DeleteFunc(slices.Clone(net.People), func(k desk.Known) bool { return k.In(desk.Work) || k.In(desk.Fans) })
			s.Net = &net
		})
		b.m.bare.Set(true)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, strings.TrimSuffix(dir, "/")+"/bare-"+x.name+".png", b.tt.Image())
	}
}
