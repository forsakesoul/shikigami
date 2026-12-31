package view

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func (b *bench) thread(id string) desk.Thread {
	return find(b.m.past.Peek().Items, func(x desk.Thread) bool { return x.ID == id })
}

func names(g group) (out string) {
	for _, x := range g.shown {
		out += x.ID
	}
	return out
}

func TestFold(t *testing.T) {
	now := time.Now()
	th := func(id, project string, days int) desk.Thread {
		return desk.Thread{ID: id, Project: project, State: desk.Closed, Last: now.Add(-time.Duration(days)*24*time.Hour - time.Minute)}
	}
	items := []desk.Thread{th("a", "x", 0), th("b", "y", 1), th("c", "x", 1), th("d", "x", 1), th("e", "x", 2), th("f", "x", 2), th("g", "x", 3), th("h", "x", 9), th("i", "z", 30), th("j", "z", 31), th("k", "y", 40)}
	items[4].Pinned = true
	items[10].State = desk.Idle
	got := fold(items, now, false, nil)
	if len(got) != 4 || got[0].name != pinnedGroup || names(got[0]) != "e" || names(got[1]) != "acdfg" || got[1].rest != 1 || names(got[2]) != "bk" || got[3].name != olderGroup || got[3].rest != 1 {
		t.Fatalf("%+v", got)
	}
	got = fold(items, now, false, map[string]bool{"x": true, olderGroup: true})
	if len(got) != 5 || names(got[1]) != "acdfgh" || got[4].name != "z" || len(got[4].shown) != 0 || got[4].rest != 2 {
		t.Fatalf("%+v", got)
	}
	// Unfolded, a project from long ago stays where it was.
	got = fold(items, now, false, map[string]bool{"z": true, olderGroup: true})
	if len(got) != 5 || got[4].name != "z" || names(got[4]) != "ij" {
		t.Fatalf("%+v", got)
	}
	if got = fold(items, now, true, nil); len(got) != 4 || names(got[3]) != "ij" {
		t.Fatalf("found by a search and folded away: %+v", got)
	}
}

func TestSessions(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	for _, s := range []string{"旧版迁移", "搬家清单", "每日巡检"} {
		if b.tt.HasText(s) {
			t.Errorf("%s shows", s)
		}
	}
	b.click("一周没动过的项目 1 个")
	b.click("另外 1 个") // of the first project with one: 旧版迁移
	if !b.tt.HasText("旧版迁移") {
		t.Errorf("not unfolded: %q", b.tt.Texts())
	}
	b.click("显示全部")
	b.settleFor(300 * time.Millisecond)
	if !b.tt.HasText("每日巡检") {
		t.Errorf("not all: %q", b.tt.Texts())
	}
	b.click("打开 登录页改造")
	if b.thread("s4").State != desk.Idle {
		t.Error("not opened")
	}
	b.click("置顶 登录页改造")
	if !b.thread("s4").Pinned {
		t.Error("not pinned")
	}
}

func TestSearchSessions(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	b.m.wanted.Set("巡检")
	b.tt.Frame()
	b.settleFor(300 * time.Millisecond)
	if n := len(b.m.past.Peek().Items); n != 2 || b.tt.HasText("跳过去 对账脚本") || !b.tt.HasText("每日巡检") {
		t.Fatalf("%d found, shown: %q", n, b.tt.Texts())
	}
	b.m.wanted.Set("")
	b.tt.Frame()
	b.settleFor(300 * time.Millisecond)
	if !b.tt.HasText("跳过去 对账脚本") || b.tt.HasText("每日巡检") {
		t.Fatalf("shown: %q", b.tt.Texts())
	}
}

// An idle session closes at once, one that works only after a yes.
func TestCloseSession(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	b.click("关闭 导出接口分页")
	if b.thread("s3").State != desk.Closed || !b.tt.HasText("已关闭「导出接口分页」，随时能开回来") {
		t.Fatalf("not closed: %q", b.tt.Texts())
	}
	b.click("关闭 星图发布")
	if q := b.m.question.Peek(); q == nil || q.Why != "working" || b.thread("s2").State != desk.Working {
		t.Fatal("not asked first")
	}
	b.click("取消")
	b.click("关闭 星图发布")
	b.m.confirm(b.m.question.Peek())
	b.settle()
	if b.thread("s2").State != desk.Closed {
		t.Error("not closed after the yes")
	}
}

// Looking, going back and pinning work for a build that may change nothing.
func TestReadOnlySessions(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	b.m.locked.Set(true)
	b.tt.Frame()
	b.m.Do(desk.Action{Do: desk.Close, ID: "s3"})
	b.settle()
	if b.thread("s3").State != desk.Idle {
		t.Error("closed")
	}
	b.click("打开 登录页改造")
	if b.thread("s4").State != desk.Idle {
		t.Error("not opened")
	}
}

type unreadable struct {
	desk.Service
	fails, old bool
}

func (u *unreadable) Sessions(ctx context.Context, query string, all bool) (desk.History, error) {
	if u.fails {
		return desk.History{}, errors.New("down")
	}
	h, err := u.Service.Sessions(ctx, query, all)
	h.Old = u.old
	return h, err
}

// A search that fails says so and keeps what was found before. That is not the
// same as finding nothing.
func TestSessionsUnread(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	u := &unreadable{Service: b.m.svc}
	b.m.svc = u
	search := func(s string) {
		b.m.wanted.Set(s)
		b.tt.Frame()
		b.settleFor(300 * time.Millisecond)
	}
	before := len(b.m.past.Peek().Items)
	u.fails = true
	search("巡检")
	b.has(b.m.T.SessionsFailedOld)
	if n := len(b.m.past.Peek().Items); n != before || b.tt.HasText(b.m.T.NoMatch) {
		t.Errorf("%d left, shown: %q", n, b.tt.Texts())
	}
	u.fails, u.old = false, true
	b.click(b.m.T.Net.TryAgain)
	b.has(b.m.T.SessionsOld, "每日巡检")
	if b.tt.HasText(b.m.T.SessionsFailedOld) {
		t.Error("still says that it failed")
	}
	u.old = false
	search("没有这个")
	b.has(b.m.T.NoMatch)
	if b.tt.HasText(b.m.T.SessionsFailedOld) || b.tt.HasText(b.m.T.SessionsOld) {
		t.Error("nothing found is not a failure")
	}
	// Nothing was ever read.
	b.m.past.Set(desk.History{Reading: true})
	u.fails = true
	search("巡检")
	b.has(b.m.T.SessionsFailed)
}
