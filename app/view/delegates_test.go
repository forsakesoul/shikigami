package view

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// A direct chat is named as one, and a group says that it is no more than that.
func TestScopeOf(t *testing.T) {
	m := within(t, demo.Normal, setDelegates).m
	if got := m.scopeOf(desk.Delegate{Scope: "group", Name: "林知夏", Direct: true}); got != "和 林知夏 的私聊" {
		t.Error(got)
	}
	if got := m.scopeOf(desk.Delegate{Scope: "group", Name: "发布"}); got != "群「发布」，不含私聊" {
		t.Error(got)
	}
}

// Nobody decides for the user before a yes to the whole question, and high-risk
// matters take one of their own.
func TestDelegates(t *testing.T) {
	b := within(t, demo.Normal, setDelegates)
	b.tt = ui.NewTester(b.m.Main, 1080, 5000) // it is far down a long page
	b.settle()
	if n := b.m.Glance().Asks - len(b.m.snap.Peek().Blocked); n != 3 {
		t.Errorf("%d requests wait for the user: one is put to somebody else", n)
	}
	b.click(b.m.T.LookAt)
	if len(b.m.snap.Peek().Delegates) != 1 || !b.tt.HasText("全局: 沈砚") {
		t.Fatalf("not asked first: %q", b.tt.Texts())
	}
	b.click("同意")
	if x := b.m.snap.Peek(); len(x.Delegates) != 2 || len(x.Suggested) != 0 || x.Delegates[1].Grave {
		t.Fatalf("%+v", x.Delegates)
	}
	grave := b.m.T.GraveToo + " 全局"
	b.click(grave)
	if b.m.snap.Peek().Delegates[1].Grave || b.m.question.Peek() == nil {
		t.Fatal("high-risk matters without a question")
	}
	b.click(b.m.T.Cancel)
	if b.tt.Checked(grave) {
		t.Error("the switch stayed on")
	}
	b.click(b.m.T.Remove + " 顾北辰")
	if x := b.m.snap.Peek().Delegates[0]; len(x.People) != 1 || x.People[0].Name != "林知夏" {
		t.Fatalf("%+v", x)
	}
	b.click(b.m.T.EndIt + " 全局")
	if x := b.m.snap.Peek().Delegates; len(x) != 1 {
		t.Fatalf("%+v", x)
	}
}
