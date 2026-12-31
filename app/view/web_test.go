package view

import (
	"image/png"
	"os"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestSessionGraph(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("会话图")
	b.has("ledger", "starmap", "对账脚本", "星图上线群", "在跟进", "在等回复", "另有 1 个会话没有跟进对话")
	if b.tt.HasText("对账联调") {
		t.Error("shows what another session has in hand")
	}
	b.click("对账脚本")
	b.click("对账联调 在跟进")
	b.click("交给「星图发布 · starmap」")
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

// Nothing stands on anything else, however much a session has in hand.
func TestWeave(t *testing.T) {
	var list []desk.Worker
	var matters []desk.Matter
	for i := range 12 {
		list = append(list, desk.Worker{ID: itoa(i), Project: itoa(i / 4), Open: true})
	}
	for i := range 15 {
		matters = append(matters, desk.Matter{Chat: itoa(i % 13), Session: "3", Who: itoa(i % 9)})
	}
	l := weave(list, matters, 500)
	if len(l.workers) != 12 || len(l.chats) != 13 || len(l.people) != 9 || len(l.projects) != 3 {
		t.Fatalf("%+v", l)
	}
	for _, x := range []struct {
		at   map[string]float32
		high float32
	}{{l.workers, workHigh}, {l.chats, matterHigh}, {l.people, personR*2 + 20}} {
		for a, y := range x.at {
			if y < 0 || y+x.high > l.high {
				t.Error(a, y, l.high)
			}
			for b, z := range x.at {
				if a != b && y < z+x.high && z < y+x.high {
					t.Error(a, "on", b)
				}
			}
		}
	}
}

func TestStudy(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400) // the switch is at the end of a long card
	on := func(key string) bool {
		l := find(b.m.web().People, func(k desk.Known) bool { return k.Side(key).Key != "" }).Side(key).Learn
		return l != nil && l.On
	}
	b.click("名单")
	b.click("林知夏")
	b.click(b.m.T.Recall.Rest)
	b.has("读微信里的私聊", "只读你们两个人的私聊")
	b.click("读微信里的私聊 林知夏")
	b.click(b.m.T.AI.Use)
	if !on("wechat:p1w") {
		t.Error("not on")
	}
	b.click(b.m.T.Net.Sources)
	b.has(b.m.T.Learn.Lead, "还没打开过", "现在只读你选的")
	b.click("微信")
	b.has("梳理微信里的聊天？", "每天最多问 20 次")
	b.click("开始")
	b.has("正在数微信，第 36 个，共 221 个聊天", "已出现 21 人", "大约还要 4 分钟")
	b.click("微信")
	b.has("你关掉的，记下的还在")
	b.m.Do(desk.Action{Do: desk.ForgetAll, App: desk.WeChat})
	b.settle()
	b.has("清掉从微信读到的？")
	b.click("清掉")
	b.has("还没打开过")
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
	b.has(b.m.T.Recall.Title) // the card is open
	b.m.page.Set(pageHome)
	b.settle()
	b.click("按这个重写")
	if len(b.m.snap.Peek().Asks) != 5 {
		t.Error("still waits")
	}
}
