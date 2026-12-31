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

func pausedToo(s *desk.Snapshot) {
	s.Paused = true
	s.Learning = desk.Learning{On: true, Why: "paused", Last: time.Now(), Waits: map[desk.App]string{desk.WeChat: "paused"}}
	n := *s.Net
	n.Readings = []desk.Reading{{App: desk.Lark, On: true, State: "off", Why: "paused"}, {App: desk.WeChat, On: true, State: "off", Why: "paused", Done: 0, Total: 12, Of: "chats"}}
	s.Net = &n
}

// Wherever the learning is shown it says that it is paused, with the way on.
func TestLearningPaused(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	held := b.m.T.Learn.Held(true)
	b.alter(pausedToo)
	b.settle()
	b.has(held, b.m.T.ResumeAll)
	b.m.toLearning()
	b.settle()
	b.has(held, b.m.T.ResumeAll)
	b.m.Go(pageSettings)
	b.settle()
	b.has(held)
	b.m.goOn()
	b.settle()
	if b.m.snap.Peek().Paused {
		t.Error("still paused")
	}
	// Switched on during a pause: said at once.
	b.alter(pausedToo)
	b.settle()
	var said ui.Toast
	b.m.say = func(x ui.Toast) { said = x }
	for _, a := range []desk.Action{{Do: desk.Learn, App: desk.Lark}, {Do: desk.LearnAll, App: desk.WeChat}} {
		said = ui.Toast{}
		if b.m.done(a); said.Title != held || said.OnAction == nil {
			t.Error(a.Do, said.Title)
		}
	}
}

// Every app says it in the same words, and a time only where there is one.
func TestReadingSays(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.m.toLearning()
	l, soon := b.m.T.Learn, time.Now().Add(5*time.Minute)
	for _, a := range []desk.App{desk.Lark, desk.WeChat, desk.Telegram} {
		name := b.m.T.Net.Apps[string(a)]
		for _, x := range []struct {
			r    desk.Reading
			want []string
		}{
			{desk.Reading{On: true, State: "read"}, []string{l.Begun}},
			{desk.Reading{On: true, State: "read", Done: 1, Total: 5, Of: "chats"}, []string{l.Chats(1, 5)}},
			{desk.Reading{On: true, State: "read", Done: 1, Total: 5, Of: "chats", Minutes: 20}, []string{l.Left(20)}},
			{desk.Reading{On: true, State: "read", Done: 2, Total: 40, Of: "people"}, []string{l.People(2, 40)}},
			{desk.Reading{On: true, State: "wait", Why: "busy", Next: soon, Total: 12, Of: "chats"}, []string{l.Waits["busy"], l.Next(b.m.at(soon)), l.Chats(0, 12)}},
			{desk.Reading{On: true, State: "wait", Why: "unread"}, []string{l.Wait("unread", name), l.Soon}},
			{desk.Reading{State: "off", Why: "closed"}, []string{l.Closed}},
			{desk.Reading{On: true, State: "done", Known: 64}, []string{l.Known(64, ""), l.Who}},
		} {
			x.r.App = a
			b.alter(func(s *desk.Snapshot) {
				n := *s.Net
				n.Readings = []desk.Reading{x.r}
				s.Net = &n
			})
			b.settle()
			b.has(append(x.want, name, l.States[x.r.State])...)
			if x.r.Minutes == 0 && b.tt.HasText("大约还要") {
				t.Error("guesses a time", x.r)
			}
		}
	}
}

// Only what decides something is asked. The rest is in use, and listed.
func TestDoubts(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400)
	b.m.toLearning()
	b.settle()
	l, d, n := b.m.T.Learn, b.m.web().Doubts[0], b.m.guesses()
	b.has(l.Doubts(1), l.Boss(d.Name, d.BossName), l.Twice, l.InUse(n-1))
	b.click(l.Unclear + " " + d.Name)
	if b.tt.HasText(l.Boss(d.Name, d.BossName)) {
		t.Error("asks again")
	}
	b.click(l.See)
	if b.m.peopleTab.Peek() != 1 || !b.m.onlyGuesses.Peek() {
		t.Fatal(b.m.peopleTab.Peek())
	}
	for _, k := range b.m.web().People {
		if k.Left == "" && guessedOf(k) == 0 && !strings.Contains(k.Name, " ") && b.tt.HasText(k.Name) && !b.guessedAbout(k.Name) {
			t.Error("listed without a guess:", k.Name)
		}
	}
	b.click(l.Everyone)
	if b.m.onlyGuesses.Peek() {
		t.Error("still only those")
	}
}

// guessedAbout tells whether a name also stands in the card of the user.
func (b *bench) guessedAbout(name string) bool {
	for _, p := range b.m.web().Me {
		if strings.Contains(p.Text, name) {
			return true
		}
	}
	return false
}

func TestReadingShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	now := time.Now()
	for _, x := range []struct {
		name, lang string
		w, h       int
		of         []desk.Reading
	}{
		{"sort-read", "zh-Hans", 1120, 900, []desk.Reading{{App: desk.Lark, On: true, State: "read", Done: 128, Total: 342, Of: "chats", Minutes: 20}, {App: desk.WeChat, On: true, State: "read", Done: 36, Total: 210, Of: "chats"}, {App: desk.Telegram, State: "off", Why: "never"}}},
		{"sort-wait", "zh-Hans", 1120, 900, []desk.Reading{{App: desk.Lark, On: true, State: "wait", Why: "busy", Next: now.Add(5 * time.Minute), Done: 128, Total: 342, Of: "chats"}, {App: desk.WeChat, On: true, State: "wait", Why: "today", Next: now.Add(24 * time.Hour), Done: 12, Total: 40, Of: "people"}, {App: desk.Telegram, On: true, State: "off", Why: "quota"}}},
		{"sort-done", "zh-Hans", 860, 760, []desk.Reading{{App: desk.WeChat, On: true, State: "done", Known: 64, Last: now}}},
		{"sort-es", "es", 860, 900, []desk.Reading{{App: desk.WeChat, On: true, State: "read"}, {App: desk.Telegram, State: "off", Why: "closed", Named: 2}}},
		{"sort-ja", "ja", 860, 900, []desk.Reading{{App: desk.WeChat, On: true, State: "wait", Why: "records", Total: 210, Of: "chats"}}},
	} {
		b := open(t, demo.Normal, pagePeople)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.peopleTab.Set(4)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), float32(x.h))
		b.alter(func(s *desk.Snapshot) {
			n := *s.Net
			n.Readings = x.of
			s.Net = &n
		})
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
