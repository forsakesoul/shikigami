package view

import (
	"image/png"
	"os"
	"strings"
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

func TestStudy(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	on := func(key string) bool {
		l := find(b.m.web().People, func(k desk.Known) bool { return k.Side(key).Key != "" }).Side(key).Learn
		return l != nil && l.On
	}
	b.click("名单")
	b.click("林知夏")
	b.has("从微信聊天里学习", "只读你和 TA 的私聊")
	b.click("从微信聊天里学习 林知夏")
	if !on("wechat:p1w") {
		t.Error("not on")
	}
	b.click("来源与规则")
	b.has("资料从哪里来", "从飞书聊天里学习", "只读你点名的人", "还没有读过", "抖音评论")
	b.click("从微信聊天里学习 林知夏")
	if on("wechat:p1w") || !on("wechat:p6") {
		t.Error("the wrong one is off")
	}
	b.alter(func(s *desk.Snapshot) {
		for i := range s.Net.People {
			for j := range s.Net.People[i].Sides {
				s.Net.People[i].Sides[j].Learn = nil
			}
		}
	})
	if b.tt.HasText("只读你点名的人") {
		t.Error("offered without WeChat")
	}
}

func TestWrittenBy(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.alter(func(s *desk.Snapshot) {
		s.Asks = []desk.Ask{{ID: "a2", From: "对账脚本", To: "林知夏", Who: "p1", Text: "明天能对一下么"}}
	})
	b.has("按：")
	if dir := os.Getenv("SHOTS"); dir != "" {
		if f, err := os.Create(dir + "/basis.png"); err == nil {
			_ = png.Encode(f, b.tt.Image())
			_ = f.Close()
		}
	}
	text := b.m.basis("p1")
	if !strings.Contains(text, "和你同一间") || !strings.Contains(text, "？") || !strings.HasPrefix(text, "按：") {
		t.Error(text)
	}
	b.click("看资料")
	if b.m.Page() != pagePeople {
		t.Fatal(b.m.Page())
	}
	b.has("从微信聊天里学习") // the card is open
	b.m.page.Set(pageHome)
	b.settle()
	b.click("按这个重写")
	if len(b.m.snap.Peek().Asks) != 2 {
		t.Error("still waits")
	}
}

func TestProgress(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.alter(func(s *desk.Snapshot) { s.Learning = desk.Learning{On: true, Done: 3, Total: 20} })
	b.has("已认识", "正在读聊天 3/20")
}
