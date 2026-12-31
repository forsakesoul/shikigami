package view

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func asked() []desk.Dilemma {
	at := time.Now().Add(-6 * time.Minute)
	return []desk.Dilemma{
		{ID: "om_1#1", Who: "ou_1", Name: "林知夏", At: at, Question: "导出接口每页给多少条", Background: "测试环境一页 100 条要 3 秒，50 条 1 秒。客户端两种都支持", Options: []string{"50 条", "100 条"}, Otherwise: "先停在这里，明天下午影响客户端联调"},
		{ID: "om_1#2", Who: "ou_1", Name: "林知夏", At: at, Question: "登录页先用旧文案吗", Background: "设计说周四给，周三要提测", Options: []string{"先用旧的", "等设计稿"}, Best: 1, Otherwise: "周三提测会晚一天"},
		{ID: "om_2#1", Who: "ou_2", Name: "顾言", At: at, Question: "周报放哪", Background: "两边都有人看", Options: []string{"文档", "群里"}, Otherwise: "先不发"},
	}
}

// What others ask stands by person. One click or a sentence answers, and what
// was answered is gone.
func TestDecideFor(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.waits()
	b.settle()
	w := b.m.T.Decide
	if b.tt.HasText(w.Sub) {
		t.Fatal("shown without a question")
	}
	b.d.Ask(asked()...)
	b.settle()
	b.has(w.Title("林知夏"), w.Title("顾言"), "登录页先用旧文案吗", w.Best, w.Otherwise("周三提测会晚一天"))
	left := func(n int) {
		t.Helper()
		if got := len(b.m.snap.Peek().Decide); got != n {
			t.Fatalf("%d left, not %d", got, n)
		}
	}
	b.click("导出接口每页给多少条 A. 50 条")
	left(2)
	b.click(w.Send + " 登录页先用旧文案吗") // nothing written
	left(2)
	b.m.answer("om_1#2").Set("先用旧的，我去催")
	b.settle()
	b.click(w.Send + " 登录页先用旧文案吗")
	left(1)
	if b.tt.HasText(w.Title("林知夏")) {
		t.Error("still there with nothing to decide")
	}
	b.click(w.Skip + " 周报放哪")
	left(0)
}

func twoSides() desk.Dilemma {
	return desk.Dilemma{ID: "sides|wechat|1@chatroom", Name: "观鸟周末群", At: time.Now().Add(-6 * time.Minute), Sides: true, Best: -1, Otherwise: "两边照旧",
		Question: "值班和会话「行程表」都在这个群里回", Background: "现在对方接着「行程表」的话说的归它，其余归值班。",
		Options: []string{"交给「行程表」，直接发。想收回，在对话页把这个群换回值班", "交给值班，「行程表」不再往这里发", "先都留着，不再提醒"}}
}

// A group in which two sides answer: options only, nothing goes out to anybody.
func TestTwoSides(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.waits()
	b.d.Ask(twoSides())
	b.settle()
	w := b.m.T.Decide
	b.has("观鸟周末群", w.Otherwise("两边照旧"))
	for _, no := range []string{w.Title("观鸟周末群"), w.Sub, w.Skip} {
		if b.tt.HasText(no) {
			t.Errorf("%q does not belong here", no)
		}
	}
	b.click(twoSides().Question + " A. " + twoSides().Options[0])
	if len(b.m.snap.Peek().Decide) != 0 {
		t.Error("still there")
	}
	b.has(w.Set)
}

func TestDecideForShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, dark := range []bool{false, true} {
		b := open(t, demo.Normal, pageChats)
		b.waits()
		b.tt = ui.NewTester(b.m.Main, 1080, 900)
		b.tt.SetDark(dark)
		b.d.Ask(append(asked()[:1], twoSides())...)
		b.settle()
		shoot(t, dir+map[bool]string{false: "/decide.png", true: "/decide-dark.png"}[dark], b.tt.Image())
	}
}
