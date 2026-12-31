package view

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// What a session loosened is on the overview until the user has a word on it.
func TestLoosened(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400)
	b.settle()
	w := b.m.T.Origin
	if b.tt.HasText(w.Title) {
		t.Fatal("shown without a reason")
	}
	b.d.Loosen("c1", "对账脚本", "回短一点")
	b.settle()
	b.has(w.Title, w.Limit("10", "30"), w.By("对账脚本"))
	b.click(w.Back)
	b.settle()
	if c := b.m.chatOf("c1"); c.Limit.Most != 10 || b.tt.HasText(w.Title) {
		t.Fatalf("%+v %q", c.Limit, b.tt.Texts())
	}
	b.d.Loosen("c1", "对账脚本", "回短一点")
	b.settle()
	b.click(w.Keep)
	b.settle()
	if c := b.m.chatOf("c1"); c.Limit.Most != 30 || c.Origins["limit"].By != "user" || b.tt.HasText(w.Title) {
		t.Fatalf("%+v", c)
	}
}

// A chat says who set what, and does not call a session's words the user's.
func TestOrigins(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	w, who := b.m.T.Origin, 0
	b.tune("c1")
	if b.tt.HasText(w.Unknown) || b.tt.HasText(w.User) { // a default, or an older shikigami
		t.Fatalf("%q", b.tt.Texts())
	}
	b.d.Loosen("c1", "对账脚本", "回短一点")
	b.settle()
	b.has(w.User)
	b.click(b.m.T.Tune.Fine)
	b.has(w.By("对账脚本"))
	b.click(b.m.T.Tune.Speak.Item)
	b.has(w.Theirs[who], "回短一点", w.By("对账脚本"))
	if b.tt.HasText(b.m.T.Tune.Speak.Wants[who]) {
		t.Error("in the user's name")
	}
	b.click(w.Keep)
	b.settle()
	b.has(b.m.T.Tune.Speak.Wants[who], w.User)
}

func TestOriginShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, page string
		dark             bool
	}{{"origin-home", "zh-Hans", pageHome, false}, {"origin-home-dark", "zh-Hans", pageHome, true}, {"origin-home-es", "es", pageHome, false}, {"origin-tune", "zh-Hans", pageChats, false}, {"origin-speak", "zh-Hans", pageChats, false}} {
		b := open(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 1000)
		b.tt.SetDark(x.dark)
		b.settle()
		b.d.Loosen("c1", map[string]string{"zh-Hans": "对账脚本", "es": "Script de pagos"}[x.lang], "回短一点，别聊价格")
		b.settle()
		if x.page == pageChats {
			b.tune("c1")
			b.click(b.m.T.Tune.Fine)
			if x.name == "origin-speak" {
				b.click(b.m.T.Tune.Speak.Item)
			}
			b.tt.Advance(time.Second)
		}
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
