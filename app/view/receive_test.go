package view

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// The settings say what is read from login on, and X, which only had commands.
func TestReceive(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 4200)
	b.settle()
	w := b.m.T.Receive
	b.has(w.Title, w.Every(20), w.Idle, w.XIn("Work"), w.Comments)
	b.click(w.Title + " " + b.m.appName(desk.WeChat))
	b.click(w.Comments)
	b.click(w.XTitle)
	x := b.m.snap.Peek().Receive
	if x.Apps[1].Auto != "on" || !x.X.Comments || x.X.On {
		t.Errorf("%+v %+v", x.Apps, x.X)
	}
	b.has(w.XOff)
	if b.tt.HasText(w.Comments) {
		t.Error("replies on X while that is off")
	}
	b.m.snap.Update(func(s desk.Snapshot) desk.Snapshot {
		s.Receive = &desk.Receive{Apps: []desk.Receiver{{App: desk.Lark, Auto: "stale"}, {App: desk.WeChat, Auto: "off"}}, X: &desk.Posts{}, Failed: string(desk.WeChat)}
		return s
	})
	b.settle()
	b.has(w.Stale, w.Failed, w.XNew) // that one among the connections
}

func TestHooks(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	b.tt = ui.NewTester(b.m.Main, 1080, 5200)
	b.settle()
	w := b.m.T.Receive
	b.has(w.Hooks, w.HookOf("Codex"), w.HookOff)
	b.click(w.Hooks + " Codex")
	if x := b.m.snap.Peek().Receive.Hooks; !x[0].On || !x[1].On {
		t.Errorf("%+v", x)
	}
}
