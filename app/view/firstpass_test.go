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

// knowsNothing opens the card of somebody in WeChat about whom nothing is known, and why.
func knowsNothing(t *testing.T, lang, by string, w, h int) *bench {
	b := open(t, demo.Normal, pagePeople)
	b.d.Speak(lang)
	b.m.Speak(words.For(lang))
	b.settle()
	b.m.openCard = "wechat:p6"
	b.tt = ui.NewTester(b.m.Main, float32(w), float32(h))
	b.alter(func(s *desk.Snapshot) {
		n := *s.Net
		n.People = append([]desk.Known{}, n.People...)
		for i, k := range n.People {
			if k.ID == "wechat:p6" {
				k.Sides = append([]desk.Side{}, k.Sides...)
				k.Gist, k.Moments = desk.Gist{}, nil
				k.Sides[0].Parts = []desk.Part{{What: "relation", By: by}}
				n.People[i] = k
			}
		}
		s.Net = &n
	})
	b.settle()
	return b
}

// Not read yet, not to be read, and read without finding anything are said apart.
func TestWhyNothingIsKnown(t *testing.T) {
	seen := map[string]bool{}
	for _, by := range []string{"queue", "now", "unread", "noanswer", "unclear"} {
		b := knowsNothing(t, "zh-Hans", by, 1120, 900)
		text := b.m.T.Net.By[by]
		if text == "" || seen[text] {
			t.Fatal(by, text)
		}
		seen[text] = true
		b.has(text)
		for _, lang := range []string{"en", "ja", "es"} {
			if words.For(lang).Net.By[by] == "" {
				t.Error(lang, by)
			}
		}
	}
}

func TestLost(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	l := b.m.T.Learn
	got := b.m.readingText(desk.Reading{App: desk.WeChat, On: true, State: "wait", Why: "spare", Of: "people", Done: 12, Total: 89, Lost: 2, Next: time.Now().Add(time.Hour)})
	for _, x := range []string{l.Waits["spare"], l.Lost(2), l.People(12, 89)} {
		if !strings.Contains(got, x) {
			t.Error(got, "without", x)
		}
	}
}

func TestFirstPassShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		for _, by := range []string{"queue", "unread", "unclear"} {
			b := knowsNothing(t, lang, by, 1120, 800)
			b.tt.Advance(time.Second)
			shoot(t, dir+"/card-"+by+"-"+lang+".png", b.tt.Image())
		}
		b := open(t, demo.Normal, pagePeople)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.m.peopleTab.Set(4)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1000, 900)
		now := time.Now()
		b.alter(func(s *desk.Snapshot) {
			n := *s.Net
			n.Readings = []desk.Reading{
				{App: desk.WeChat, On: true, State: "read", Of: "people", Done: 12, Total: 89, Minutes: 77, Lost: 2, Now: "林秋", Since: "2026-03-27"},
				{App: desk.Slack, On: true, State: "wait", Why: "spare", Next: now.Add(52 * time.Hour), Of: "people", Done: 12, Total: 40, Asks: 28, First: 31, Spare: 9, Until: now.Add(52 * time.Hour), Since: "2026-10-02"},
				{App: desk.Telegram, On: true, State: "read", Of: "people", Done: 5, Total: 28, More: 23, First: 25, Since: "2026-10-02"}}
			s.Net = &n
		})
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, dir+"/page-"+lang+".png", b.tt.Image())
	}
}
