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
	n.Sweep = &desk.Sweep{On: true, Counted: []int{0, 12}, Why: "paused"}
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

func TestLearningSays(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.m.toLearning()
	l := b.m.T.Learn
	set := func(x desk.Learning, y desk.Sweep) {
		b.alter(func(s *desk.Snapshot) {
			s.Learning = x
			n := *s.Net
			n.Sweep = &y
			s.Net = &n
		})
		b.settle()
	}
	set(desk.Learning{On: true}, desk.Sweep{On: true, Counted: []int{0, 0}})
	b.has(b.m.T.LearnSoon)
	set(desk.Learning{On: true, Last: time.Now(), Nothing: true}, desk.Sweep{On: true, Counted: []int{0, 12}, Why: "records"})
	b.has(l.Nothing(b.m.ago(time.Now())()), b.m.T.Net.AllCount(0, 12), l.Waits["records"])
	set(desk.Learning{On: true, Last: time.Now(), Done: 1, Total: 5, Why: "busy"}, desk.Sweep{On: true, Counted: []int{0, 0}, Why: "unread"})
	b.has(b.m.T.Reading(1, 5), l.Waits["busy"], l.Waits["unread"])
}

// As many as the button says can be confirmed where it leads.
func TestGuesses(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.alter(func(s *desk.Snapshot) {
		n := *s.Net
		n.Mine = []desk.Duty{{ID: "s1", Text: "说话短"}}
		s.Net = &n
	})
	b.settle()
	b.tt = ui.NewTester(b.m.Main, 1080, 4000)
	b.settle()
	n := b.m.guesses()
	if n < 2 {
		t.Fatal(n)
	}
	b.click(b.m.T.Learn.Guesses(n))
	if b.m.page.Peek() != pagePeople || b.m.peopleTab.Peek() != 1 || !b.m.onlyGuesses.Peek() {
		t.Fatal(b.m.page.Peek(), b.m.peopleTab.Peek())
	}
	for _, k := range b.m.web().People {
		if k.Left == "" && guessedOf(k) == 0 && !strings.Contains(k.Name, " ") && b.tt.HasText(k.Name) && !b.guessedAbout(k.Name) {
			t.Error("listed without a guess:", k.Name)
		}
		if guessedOf(k) > 0 {
			b.has(k.Name)
		}
	}
	b.click(b.m.T.Net.Me)
	b.has(b.m.T.Guessed("说话短"))
	b.click(b.m.T.Learn.Everyone)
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

func TestLearningShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		tab, w, h        int
		paused, guesses  bool
		nothing          bool
	}{
		{"learn-paused", "zh-Hans", pagePeople, 4, 1120, 860, true, false, false}, {"learn-top", "zh-Hans", pagePeople, 1, 1120, 760, true, false, false},
		{"learn-guesses", "zh-Hans", pagePeople, 1, 1120, 760, false, true, false}, {"learn-es", "es", pagePeople, 1, 860, 640, true, false, false}, {"learn-settings", "zh-Hans", pageSettings, 0, 1120, 2700, true, false, false}, {"learn-nothing", "en", pagePeople, 1, 860, 640, false, false, true}, {"learn-wide", "en", pagePeople, 0, 1120, 760, false, false, true},
	} {
		b := open(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.peopleTab.Set(x.tab)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), float32(x.h))
		b.alter(func(s *desk.Snapshot) {
			if x.paused {
				pausedToo(s)
			}
			s.Learning.Nothing = x.nothing
		})
		b.m.onlyGuesses.Set(x.guesses)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
