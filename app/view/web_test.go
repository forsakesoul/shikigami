package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestSessionGraph(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("会话图")
	b.has("ledger", "starmap", "对账脚本", "对账联调", "星图上线群", "在跟进", "在等回复", "另有 1 个会话没有跟进对话")
	b.click("对账联调")
	if err := b.tt.ChooseMenuItem("交给「星图发布 · starmap」"); err != nil {
		t.Fatal(err)
	}
	b.settle()
	b.has("把「对账联调」交给另一个会话？", "星图发布 · starmap")
	at := func() string {
		return find(b.m.web().Web.Matters, func(m desk.Matter) bool { return m.Chat == "c2" }).Session
	}
	if at() != "s1" {
		t.Error("handed over without a yes")
	}
	b.click("交过去")
	if at() != "s2" {
		t.Error(at())
	}
}

// Nothing stands on anything else, and every line ends at something.
func TestWeave(t *testing.T) {
	var web desk.Web
	for i := range 12 {
		id := itoa(i)
		web.Sessions = append(web.Sessions, desk.Worker{ID: id, Name: id, Project: itoa(i % 3), Open: true})
		for j := range i % 4 {
			web.Matters = append(web.Matters, desk.Matter{Chat: itoa(i*10 + j%3), Session: id, Who: itoa(j)})
		}
	}
	l := weave(web)
	if l.idle != 3 {
		t.Error(l.idle)
	}
	for _, column := range []map[string]int{l.chats, l.people} {
		seen := map[int]bool{}
		for _, row := range column {
			if seen[row] || row >= l.rows {
				t.Error("two in one place", column)
			}
			seen[row] = true
		}
	}
	seen := map[int]bool{}
	for _, column := range []map[string]int{l.projects, l.workers} {
		for _, row := range column {
			if seen[row] || row >= l.rows {
				t.Error("two in one place")
			}
			seen[row] = true
		}
	}
}
