package view

import (
	"slices"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// With two accounts in WeChat each has a switch, and a chat says whose it is.
func TestTwoAccounts(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	if !b.tt.HasText("接管微信私聊") {
		t.Fatal("no switch for the only account")
	}
	x := b.m.snap.Peek()
	x.Accounts = []desk.Seat{{App: desk.WeChat, Name: "工作"}, {App: desk.WeChat, ID: "wxid_second", Name: "客服", All: true}}
	b.m.snap.Set(x)
	b.settle()
	if slices.Contains(b.tt.Texts(), "接管微信私聊") || !b.tt.HasText("接管微信私聊 · 工作") || !b.tt.HasText("接管微信私聊 · 客服") {
		t.Fatalf("%q", b.tt.Texts())
	}
	for name, want := range map[string]bool{"工作": false, "客服": true} {
		x, ok := b.tt.AccessByRole(ui.RoleSwitch, "接管微信私聊 · "+name)
		if !ok || x.Checked != want {
			t.Errorf("%s: %+v", name, x)
		}
	}
	c := desk.Chat{App: desk.WeChat, Scope: desk.Person}
	one, _ := b.m.lastLine(c)
	c.Account = "客服"
	if got, _ := b.m.lastLine(c); got != one+" · 客服" {
		t.Error(got)
	}
}
