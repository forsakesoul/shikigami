package view

import (
	"image/png"
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func handedOver() *desk.Handover {
	gu, lin := desk.Heir{ID: "gu", Name: "顾言"}, desk.Heir{ID: "lin", Name: "小林"}
	return &desk.Handover{Days: "12月30日 – 1月5日", State: "ready", Missed: 1, Choices: []desk.Heir{gu, lin},
		People: []desk.Portion{{Heir: gu, Pieces: []desk.Piece{
			{ID: "1", Title: "导出接口分页", Project: "星图", Stands: "接口写完了，测试环境能用", May: "每页 50 条还是 100 条", Links: []string{"https://example.com/pull/128"}},
			{ID: "2", Title: "登录页文案", Project: "星图", Stands: "在等设计给最后一版", May: "设计没按时给，要不要先用旧文案"},
			{ID: "3", Title: "v1.8.3 发布", Project: "星图", Stands: "测试通过，还没发", Own: true},
		}}},
		Rest: []desk.Piece{{ID: "4", Title: "对一下报表口径", Stands: "两边数字还差一点", Unclear: true}}}
}

func shown(t *testing.T, x *desk.Handover) *bench {
	b := open(t, demo.Normal, pageHome)
	b.d.Leave(&desk.Away{On: true, Days: "12月30日 – 1月5日", Rules: []string{"项目「星图」：问 顾言"}})
	b.d.Hand(x)
	b.settle()
	return b
}

// The page shows each part, and a part goes out only after its text was shown.
func TestHandover(t *testing.T) {
	b := shown(t, handedOver())
	b.has("写好了，你点发送才会发出去", "顾言 · 3 件")
	b.click("去看 交接单")
	b.has("1. 导出接口分页", "3. v1.8.3 发布", "等你本人", "没放进去的", "分不清是哪个项目", "还有 1 条没写进来，在总览和日报里能看到")
	b.click("给小林 对一下报表口径")
	b.click("不交接 登录页文案")
	x := b.m.snap.Peek().Handover
	if len(x.People) != 2 || len(x.People[0].Pieces) != 2 || x.People[1].Name != "小林" || len(x.Rest) != 1 || x.Rest[0].ID != "2" {
		t.Fatalf("%+v", x)
	}
	b.click("改 导出接口分页")
	b.has("做到哪", "资料")
	b.click("取消")
	b.click("发给顾言")
	q := b.m.question.Peek()
	if q == nil || q.Action.Do != desk.HandSend || q.Detail == "" || !b.m.snap.Peek().Handover.People[0].Sent.IsZero() {
		t.Fatalf("sent without the text: %+v", q)
	}
	b.click("发送")
	b.has("已发出")
	if b.m.snap.Peek().Handover.People[0].Sent.IsZero() || b.tt.HasText("重新写") {
		t.Error("not sent, or still to be written anew")
	}
}

// What the user writes over one matter is saved, and is what goes out.
func TestHandoverEdit(t *testing.T) {
	b := shown(t, handedOver())
	b.m.Go(pageHandover)
	b.settle()
	b.click("改 登录页文案")
	b.click("保存")
	if p := b.m.snap.Peek().Handover.People[0].Pieces[1]; p.Title != "登录页文案" || p.Stands != "在等设计给最后一版" {
		t.Fatalf("%+v", p)
	}
}

func TestHandoverStates(t *testing.T) {
	b := shown(t, &desk.Handover{State: "failed", Why: "quota"})
	b.m.Go(pageHandover)
	b.settle()
	b.has("没写成")
	b.click("重新写")
	b.has("正在写交接单")
	b.d.Hand(&desk.Handover{State: "ready"})
	b.settle()
	b.has("没有要交接的事")
	b.d.Hand(nil)
	b.settle()
	b.has("没有要交接的事")
	x := handedOver()
	x.People[0].Unsure = true
	b.d.Hand(x)
	b.settle()
	b.has("没收到飞书的回话，不确定发出去没有。先去聊天里看一眼")
	if b.tt.HasText("不交接") {
		t.Error("changed after it may have gone out")
	}
}

// Nothing on the page stays in another language, and each question has its words.
func TestHandoverLanguages(t *testing.T) {
	for _, tag := range words.Tags {
		if tag == "zh-Hans" {
			continue
		}
		tess := desk.Heir{ID: "t", Name: "Tess"}
		x := &desk.Handover{Days: "Dec 30", State: "ready", Missed: 2, Choices: []desk.Heir{tess},
			People: []desk.Portion{{Heir: tess, Unsure: true, Pieces: []desk.Piece{{ID: "1", Title: "Atlas", Stands: "x", May: "y", Links: []string{"https://example.com"}}, {ID: "2", Title: "Release", Own: true}}}},
			Rest:   []desk.Piece{{ID: "3", Title: "Report", Unclear: true}}}
		b := open(t, demo.Normal, pageHandover)
		b.speak(tag)
		look := func(what string) {
			b.settle()
			if f := b.foreign(tag); len(f) > 0 {
				t.Errorf("%s %s: %q", tag, what, f)
			}
		}
		b.d.Hand(x)
		look("page")
		b.click(b.m.T.Handover.Edit + " Report")
		look("edit")
		b.m.Do(desk.Action{Do: desk.HandSend, ID: "t", Name: "Tess"})
		look("question")
		if b.m.question.Peek() == nil {
			t.Error("asks nothing")
		}
		b.m.dismiss()
		for _, s := range []*desk.Handover{nil, {State: "making"}, {State: "failed", Why: "quota"}, {State: "ready"}} {
			b.d.Hand(s)
			look("state")
		}
	}
}

func TestHandoverShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, dark := range []bool{false, true} {
		b := shown(t, handedOver())
		b.m.Go(pageHandover)
		b.tt = ui.NewTester(b.m.Main, 1080, 900)
		b.tt.SetDark(dark)
		b.settle()
		f, err := os.Create(dir + map[bool]string{false: "/handover.png", true: "/handover-dark.png"}[dark])
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
