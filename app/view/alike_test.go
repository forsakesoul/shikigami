package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// Only those of one name say what tells them apart.
func TestAlike(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	head := b.m.snap.Peek().Net.People[0]
	b.alter(func(x *desk.Snapshot) {
		of := func(id, name string, scope desk.Scope, about, head string) desk.Chat {
			return desk.Chat{ID: id, Name: name, App: desk.Lark, Scope: scope, State: desk.Covered, About: about, Head: head}
		}
		x.Chats = []desk.Chat{
			of("p1", "陈安", desk.Person, "账务组", ""), of("p2", "陈安", desk.Person, "设计组", ""),
			of("g1", "排障", desk.Group, "支付回调", ""), of("g2", "排障", desk.Group, "", head.Accounts[0].Key),
			of("g3", "周会", desk.Group, "每周一", ""),
		}
	})
	for id, want := range map[string]string{"p1": "账务组", "p2": "设计组", "g1": "支付回调", "g2": b.m.T.Talks.Head(head.Name), "g3": ""} {
		if got := b.m.apartBy(b.m.chatOf(id)); got != want {
			t.Errorf("%s: %q, want %q", id, got, want)
		}
	}
	line, _ := b.m.lastLine(b.m.chatOf("p1"))
	b.has("账务组 · " + line)
}
