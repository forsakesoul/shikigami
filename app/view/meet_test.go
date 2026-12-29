package view

import (
	"image/png"
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// Whoever has not started the learning finds it where they miss the people,
// without a way through the settings.
func TestMeet(t *testing.T) {
	for _, page := range []string{pageHome, pagePeople} {
		b := open(t, demo.Normal, page)
		w := b.m.T.Net
		if b.tt.HasText(w.Meet) {
			t.Error(page, "offers what is on already")
		}
		b.alter(func(s *desk.Snapshot) { s.Learning = desk.Learning{} })
		b.settle()
		b.has(w.Meet, w.MeetFrom("微信"))
		b.click(w.ReadAll)
		if b.m.question.Peek() == nil {
			t.Error(page, "starts without asking")
		}
		b.click(b.m.T.Cancel)
		b.alter(func(s *desk.Snapshot) { s.Learning = desk.Learning{} })
		b.settle()
		b.click(w.MeetFrom("微信"))
		b.has(w.From)
		if b.m.page.Peek() != pagePeople {
			t.Error(b.m.page.Peek())
		}
	}
}

// Somebody in WeChat is named right where the learning is chosen.
func TestFindFriend(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.m.toLearning()
	b.settle()
	var other desk.Side
	for _, k := range b.m.web().People {
		for _, x := range k.Sides {
			if x.Learn != nil && !x.Learn.On {
				other = x
			}
		}
	}
	b.click(b.m.T.Net.LearnThem + " " + other.Name)
	b.click(b.m.T.AI.Use)
	if l := find(b.m.web().People, func(k desk.Known) bool { return k.Side(other.Key).Key != "" }).Side(other.Key).Learn; l == nil || !l.On {
		t.Fatal(l)
	}
}

// Whoever uses DingTalk and no Lark or WeChat can name somebody there.
func TestLearnInDingTalk(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.alter(func(s *desk.Snapshot) {
		s.WeChatReady = false
		s.Apps = []desk.Connection{{App: desk.Lark, State: "missing"}, {App: desk.DingTalk, Connected: true, State: "ready"}, {App: desk.Slack, State: "missing"}}
		for i := range s.Net.People {
			for j := range s.Net.People[i].Sides {
				s.Net.People[i].Sides[j].Learn = nil
			}
		}
	})
	b.m.toLearning()
	b.settle()
	w := b.m.T.Net
	b.has(w.Study("钉钉"), w.FindFriend("钉钉"))
	if b.tt.HasText(w.Study("微信")) || b.tt.HasText(w.Study("Slack")) {
		t.Error("offered in an app that is not connected")
	}
}

// SHOTS=dir draws them, to look at.
func TestMeetShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		tab, w, h        int
		dark, none       bool
	}{
		{"meet-people", "zh-Hans", pagePeople, 0, 1120, 760, false, false}, {"meet-new", "zh-Hans", pagePeople, 0, 1120, 760, true, true},
		{"meet-home", "zh-Hans", pageHome, 0, 1120, 760, false, false}, {"meet-es", "es", pagePeople, 0, 860, 640, false, false},
		{"meet-learning", "zh-Hans", pagePeople, 4, 1120, 860, false, false},
	} {
		b := open(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.peopleTab.Set(x.tab)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), float32(x.h))
		b.tt.SetDark(x.dark)
		b.alter(func(s *desk.Snapshot) {
			s.Learning = desk.Learning{}
			if x.none {
				n := *s.Net
				n.People, n.Asks, n.Nicks, n.Org = nil, nil, nil, desk.Org{}
				s.Net = &n
			}
		})
		b.settle()
		b.tt.Advance(time.Second)
		f, err := os.Create(dir + "/" + x.name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
