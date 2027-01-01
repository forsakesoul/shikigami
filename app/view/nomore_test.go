package view

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// What was declined is listed once asked for, and goes back.
func TestNoMore(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1080, 6000)
	b.m.toLearning()
	b.settle()
	w, l := b.m.T.NoMore, b.m.T.Learn
	d := b.m.web().Doubts[0]
	b.click(l.Unclear + " " + d.Name)
	b.has(w.Title)
	says := w.Says["boss"](d.Name, d.BossName)
	if b.tt.HasText(says) {
		t.Error("open at first")
	}
	b.click(l.See + " " + w.Title)
	b.has(says, w.Old(3))
	b.click(w.Back + " " + says)
	if b.tt.HasText(says) {
		t.Error("still there")
	}
}

// A phone has the rules of chats and the permits, and says where those about
// people are.
func TestRulesOnPhone(t *testing.T) {
	b := phone(t, demo.Normal, pageSettings, "zh-Hans", Remote{})
	b.tt.Close()
	b.tt = ui.NewTester(func() { b.m.Phone(Remote{Mac: func() string { return "Studio" }}) }, 390, 6000)
	b.d.Allow("c2", "对账脚本", "改测试环境", "net.md#VPN", "只报结论")
	b.settle()
	w := b.m.T.InForce
	b.click(b.m.T.Shelves.Names[setTrust]) // it leads straight to them
	b.has(w.OnMac, b.m.T.Allowed.Mandate)
	for _, r := range ui.Untrack(b.m.inForce) {
		if r.where == ofPerson {
			t.Errorf("about a person: %q", r.title)
		}
	}
	n := len(b.m.snap.Peek().Allowed)
	b.click(b.m.T.Allowed.End + " " + b.m.T.Allowed.Mandate)
	if len(b.m.snap.Peek().Allowed) != n-1 {
		t.Error("not taken back")
	}
	if dir := os.Getenv("SHOTS"); dir != "" {
		b.tt.Close()
		b.tt = ui.NewTester(func() { b.m.Phone(Remote{Mac: func() string { return "Studio" }}) }, 390, 1500)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, dir+"/rules-phone.png", b.tt.Image())
	}
}
