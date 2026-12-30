package view

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"

	"github.com/egoist/mygo/ui"
)

// byName is a service where two people have an English name that the app does
// not know.
type byName struct {
	*demo.Service
	asked chan string
}

func (d byName) Find(ctx context.Context, app desk.App, scope desk.Scope, query string) (desk.Page, error) {
	if query == "" {
		return d.Service.Find(ctx, app, scope, query)
	}
	if app == desk.Lark && scope == desk.Person {
		d.asked <- query
		if strings.EqualFold(query, "nora") {
			return desk.Page{Items: []desk.Chat{
				{ID: "o1", Name: "苏木", App: app, Scope: scope, State: desk.Off, Who: "o1", Match: "Nora", Query: "nora"},
				{ID: "c1", Name: "林知夏", App: app, Scope: scope, State: desk.Off, Who: "c1", Match: "Nora Lin", Query: "nora"},
			}}, nil
		}
	}
	return desk.Page{}, nil
}

func search(t *testing.T, page string) (*bench, byName) {
	b := &bench{T: t, d: demo.New(demo.Normal, "zh-Hans"), todo: make(chan func(), 64)}
	b.d.Delay = 0
	svc := byName{b.d, make(chan string, 64)}
	b.m = NewModel(svc, words.For("zh-Hans"), func(fn func()) { b.todo <- fn })
	b.m.page.Set(page)
	b.m.chatTab.Set(1) // all chats
	b.tt = ui.NewTester(b.m.Main, 1080, 1600)
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	return b, svc
}

// Somebody is found by a name that only Lark knows, covered or not, and Lark is
// asked once for a word, not for every letter.
func TestFindByAnotherName(t *testing.T) {
	b, svc := search(t, pageChats)
	b.click(b.m.T.SearchChats)
	b.tt.Type("Nora")
	b.settleFor(400 * time.Millisecond)
	if !b.tt.HasText("苏木") || !b.tt.HasText("Nora") || !b.tt.HasText("林知夏") || b.tt.HasText("顾北辰") {
		t.Fatalf("shown: %q", b.tt.Texts())
	}
	if n := len(svc.asked); n != 1 {
		t.Errorf("asked %d times", n)
	}
	b.tt.Type("x")
	b.settleFor(400 * time.Millisecond)
	if b.tt.HasText("苏木") || b.tt.HasText("林知夏") {
		t.Errorf("an old answer stays: %q", b.tt.Texts())
	}
}

func TestFindPeopleByAnotherName(t *testing.T) {
	b, _ := search(t, pagePeople)
	b.click("名单")
	b.click(b.m.T.Net.Search)
	b.tt.Type("nora")
	b.settleFor(400 * time.Millisecond)
	if !b.tt.HasText("苏木") || b.tt.HasText("江迟") {
		t.Fatalf("shown: %q", b.tt.Texts())
	}
}
