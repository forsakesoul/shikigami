package view

import (
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// SHOTS=dir draws them, to look at.
func TestDailyShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS")
	}
	for _, k := range []struct{ name, lang, open, one string }{{"day", "zh-Hans", "", ""}, {"person", "zh-Hans", "person", ""}, {"one", "zh-Hans", "", "starmap"}, {"day-es", "es", "group", ""}, {"week", "zh-Hans", "week", ""}, {"week-en", "en", "week", ""}, {"one-ja", "ja", "", "starmap"}} {
		b := open(t, demo.Normal, pageDaily)
		b.d.Speak(k.lang)
		b.m.Speak(words.For(k.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 1250)
		b.m.readDay("")
		b.settle()
		if k.open == "week" {
			b.m.readWeek("")
			b.settle()
		} else if k.open != "" {
			b.m.splitBy(k.open)
			b.settle()
		}
		if k.one != "" {
			b.m.dayOf(subject{"project", k.one, k.one}, b.m.day.Peek().Day)
			b.settle()
		}
		shoot(t, dir+"/"+k.name+".png", b.tt.Image())
	}
	r := Remote{Forget: func() error { return nil }, Changed: func() {}, Mac: func() string { return "Studio" }}
	b := phone(t, demo.Normal, pageHome, "zh-Hans", r)
	b.tt = ui.NewTester(func() { b.m.Phone(r) }, 390, 1400)
	b.settle()
	b.click("日报")
	shoot(t, dir+"/phone.png", b.tt.Image())
	b.click(b.m.T.Daily.Spans[1])
	shoot(t, dir+"/phone-week.png", b.tt.Image())
}
