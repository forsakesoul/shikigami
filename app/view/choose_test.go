package view

import (
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func chooses(took int) func(*desk.Snapshot) {
	return func(x *desk.Snapshot) {
		x.Board, x.Blocked, x.Awaits, x.Runs = nil, nil, nil, nil
		x.Asks = []desk.Ask{{ID: "w1", From: "周报邮件", At: time.Now(), CanOpen: true, Calm: true, Text: "全文", Question: "这周的邮件标题用哪一句",
			Next: "把标题写进草稿", Picks: "本周更新\n周五见，附上三张新首页的截图和一段说明", Best: 2, Took: took}}
	}
}

// One press answers what a session waits for.
func TestChoose(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	x := &taker{Service: b.m.svc}
	b.m.svc = x
	b.alter(chooses(0))
	w := b.m.T.Board
	b.has("这周的邮件标题用哪一句", "本周更新", w.Advised, w.Send)
	if b.tt.HasText(b.m.T.Calm.Title) || b.tt.HasText(b.m.T.NothingWaits) {
		t.Error("listed twice, or not at all")
	}
	b.click("A. 本周更新")
	if want := (desk.Action{Do: desk.Reply, ID: "w1", Name: "周报邮件", Text: "A"}); len(x.did) != 1 || x.did[0] != want {
		t.Fatalf("%+v", x.did)
	}
	b.m.answer("w1").Set(" 都不要 ")
	b.settle()
	b.click(w.Send + " 周报邮件")
	if len(x.did) != 2 || x.did[1].Text != "都不要" {
		t.Fatalf("%+v", x.did)
	}
}

// Where the session went ahead, that is said, and the choice can be changed.
func TestChooseTook(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	x := &taker{Service: b.m.svc}
	b.m.svc = x
	b.alter(chooses(2))
	w := b.m.T.Board
	b.has(w.Took("B. 周五见，附上三张新首页的截图和一段说明"), w.Fine)
	if b.tt.HasText("本周更新") {
		t.Error("the choices show before the user wants them")
	}
	if n := b.m.Glance().Asks; n != 0 {
		t.Errorf("%d count as waiting", n)
	}
	b.click(w.Change + " 这周的邮件标题用哪一句")
	b.click("A. 本周更新")
	b.click(w.Fine + " 这周的邮件标题用哪一句")
	if len(x.did) != 2 || x.did[0].Text != "A" || x.did[1].Text != "B" {
		t.Fatalf("%+v", x.did)
	}
}

// The island has the same choices.
func TestChooseIsland(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	x := &taker{Service: b.m.svc}
	b.m.svc = x
	b.alter(func(x *desk.Snapshot) { chooses(0)(x); x.Asks[0].Calm = false })
	b.x.show(full)
	b.settle()
	b.has("这周的邮件标题用哪一句")
	if dir := os.Getenv("SHOTS"); dir != "" {
		shoot(t, dir+"/choose-island.png", b.tt.Image())
	}
	b.click("A. 本周更新")
	if len(x.did) != 1 || x.did[0].Do != desk.Reply || x.did[0].Text != "A" {
		t.Fatalf("%+v", x.did)
	}
}

// What waits for somebody else is a number until the user looks.
func TestBoardOnOthers(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.alter(func(x *desk.Snapshot) {
		x.Board = []desk.Pending{{ID: "1", What: "对字段", Waits: "林知夏"}, {ID: "2", What: "问排期", Waits: "陈安"}}
	})
	if b.tt.HasText("对字段") {
		t.Error("shown at once")
	}
	b.click(b.m.T.Board.OnOthers(2))
	b.has("对字段", "问排期")
}

// A code shows with the time it is good for, and goes by itself.
func TestChooseCode(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	with := func(change func(*desk.Ask)) {
		b.alter(func(x *desk.Snapshot) {
			chooses(0)(x)
			a := &x.Asks[0]
			a.Question, a.Next, a.Picks, a.Best = "绑定测试手机", "等扫码", "我在，现在生成\n先不用", 0
			change(a)
		})
	}
	w := b.m.T.Board
	with(func(*desk.Ask) {})
	b.has("我在，现在生成", "先不用")
	with(func(a *desk.Ask) { a.Making = true })
	b.has(w.Making)
	if b.tt.HasText("我在，现在生成") {
		t.Error("it can be asked for twice")
	}
	now := b.m.now.Peek()
	with(func(a *desk.Ask) { a.CodeText, a.CodeTill = "4471-XYZ", now.Add(5*time.Minute) })
	b.has("4471-XYZ", w.Till(5), w.CopyCode)
	with(func(a *desk.Ask) {
		a.CodeText, a.CodeQR, a.CodeTill = "https://example.com/pair/4471", true, now.Add(5*time.Minute)
	})
	b.has("QR")
	if dir := os.Getenv("SHOTS"); dir != "" {
		shoot(t, dir+"/choose-code.png", b.tt.Image())
	}
	b.m.now.Set(now.Add(6 * time.Minute))
	b.settle()
	b.has("我在，现在生成")
	if b.tt.HasText(w.CopyCode) {
		t.Error("still there when its time is over")
	}
}

// What is done and nobody told them about stays in sight.
func TestBoardUntold(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.alter(func(x *desk.Snapshot) {
		x.Board = []desk.Pending{{ID: "1", What: "导出支持 CSV", From: "导出接口", For: "林知夏", Ready: true}, {ID: "2", What: "加一列备注", For: "陈安"}}
	})
	b.has("导出支持 CSV", "加一列备注")
	w := b.m.T.Board
	if got := w.Waits(b.m.snap.Peek().Board[0]); got != w.Untold("林知夏") {
		t.Error(got)
	}
	b.click(w.Tick + " 导出支持 CSV")
	if dir := os.Getenv("SHOTS"); dir != "" {
		b.alter(func(x *desk.Snapshot) {
			x.Asks, x.Blocked = nil, nil
			x.Board = []desk.Pending{{ID: "1", What: "导出支持 CSV", From: "导出接口", For: "林知夏", Ready: true, Since: time.Now()}, {ID: "2", What: "加一列备注", For: "陈安", Since: time.Now()}, {ID: "3", What: "对字段", Waits: "周屿"}}
		})
		shoot(t, dir+"/board-untold.png", b.tt.Image())
	}
}

// What somebody promised shows once its time has come.
func TestBoardLate(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	now := b.m.now.Peek()
	b.alter(func(x *desk.Snapshot) {
		x.Board = []desk.Pending{{ID: "1", What: "给接口文档", Waits: "林知夏", From: "接口周会", Due: now.Add(-time.Hour)}, {ID: "2", What: "定排期", Waits: "陈安", From: "接口周会", Due: now.Add(time.Hour)}}
	})
	b.has("给接口文档", b.m.T.Board.OnOthers(1))
	if b.tt.HasText("定排期") {
		t.Error("shown before its time")
	}
}

func TestChooseShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range []string{"zh-Hans", "es"} {
		for took := range 2 {
			b := open(t, demo.Normal, pageHome)
			b.speak(tag)
			b.alter(chooses(took * 2))
			b.tt.Frame()
			shoot(t, fmt.Sprintf("%s/choose-%s-%d.png", dir, tag, took), b.tt.Image())
			p := phone(t, demo.Normal, pageHome, tag, Remote{})
			p.alter(chooses(took * 2))
			shoot(t, fmt.Sprintf("%s/choose-phone-%s-%d.png", dir, tag, took), p.tt.Image())
		}
	}
}
