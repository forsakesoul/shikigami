package view

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func signingIn(id string) desk.Ask {
	return desk.Ask{ID: id, From: "atlas-7", At: time.Now(), Text: "登录 app.example.com\n项目：星图\n账号：ex***@example.com（Bitwarden）\n会话说：看构建日志",
		Site: desk.LoginAsk{Login: desk.Login{Host: "app.example.com", Manager: "bitwarden", Item: "i1", Name: "ex***@example.com"}, Project: "星图", Why: "看构建日志", Here: true}}
}

// A sign-in is agreed to in the question alone, after Touch ID, and taken back
// in the list of what holds.
func TestSignIn(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.SignIn
	a := signingIn("w1")
	b.d.SignIn(a)
	b.settle()
	b.has(w.Wants("atlas-7", "app.example.com"))
	b.m.Ask("w1") // as from a notification
	b.settle()
	b.has(w.Title("app.example.com"), "ex***@example.com", w.Subs[0], w.Choices[3], "看构建日志")
	x := b.m.entering.Peek()
	if x == nil || x.choice.Peek() != 0 {
		t.Fatal("it must begin with the least")
	}
	x.choice.Set(3)
	b.settle()
	b.has(w.Subs[3])
	b.d.Stranger = true
	b.click(w.Yes)
	b.settle()
	b.has(w.NotYou)
	b.d.Stranger = false
	b.click(w.Yes)
	b.settle()
	if b.m.entering.Peek() != nil {
		t.Fatal("the question is still there")
	}
	b.m.Go(pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 6000)
	b.settle()
	b.has(w.RowAll, "星图 · "+w.RowAllSub)
	b.click(b.m.T.Allowed.End + " " + w.RowAll)
	b.settle()
	if b.tt.HasText(w.RowAll) {
		t.Error("not taken back")
	}
}

// Money and passwords are agreed to one time only, and elsewhere than on the
// Mac itself nothing is.
func TestSignInLimits(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.SignIn
	a := signingIn("w1")
	a.Site.Guarded = true
	b.d.SignIn(a)
	b.settle()
	b.m.Ask("w1")
	b.settle()
	b.has(w.Guarded, w.Subs[0])
	if b.tt.HasText(w.Choices[3]) {
		t.Error("more than once for money")
	}
	b.m.entering.Set(nil)
	far := signingIn("w2")
	far.Site.Here = false
	b.d.SignIn(far)
	b.settle()
	b.has(w.OnMac)
	b.m.Ask("w2")
	if b.m.entering.Peek() != nil {
		t.Error("asked where it cannot be agreed to")
	}
}

// SHOTS=dir draws them, to look at.
func TestSignInShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang          string
		w, choice           int
		dark, open, guarded bool
	}{
		{"site-home", "zh-Hans", 1120, 0, false, false, false},
		{"site-zh", "zh-Hans", 1120, 3, false, true, false},
		{"site-dark", "zh-Hans", 1120, 0, true, true, true},
		{"site-en", "en", 760, 3, false, true, false},
		{"site-ja", "ja", 760, 3, false, true, false},
		{"site-es", "es", 760, 3, true, true, false},
		{"site-es-home", "es", 760, 0, false, false, false},
	} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		a := signingIn("w1")
		a.Site.Guarded = x.guarded
		b.d.SignIn(a)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), 900)
		b.tt.SetDark(x.dark)
		b.settle()
		if x.open {
			b.m.Ask("w1")
			b.settle()
			b.m.entering.Peek().choice.Set(x.choice)
			b.settle()
		}
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
