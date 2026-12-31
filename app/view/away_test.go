package view

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func afterwards() *desk.Away {
	at := time.Now().Add(-26 * time.Hour)
	return &desk.Away{Days: "12月29日 – 1月5日", Decided: []desk.Settled{
		{ID: "d1", Text: "导出接口每页给 50 条还是 100 条", Who: "顾言", At: at, Answer: "words", Said: "50 条", Begun: true},
		{ID: "d2", Text: "埋点名要不要沿用旧的", Who: "顾言", At: at, Answer: "yes", Change: true},
		{ID: "d3", Text: "登录页先用旧文案吗", Who: "顾言", At: at, Answer: "no"},
	}, Did: []desk.Deed{{Text: "修好测试环境的登录报错", Undo: "撤回那次提交", By: "星图登录", At: at}}}
}

// While the leave is set its page shows who decides and ends it; afterwards
// only what has not begun can still be changed.
func TestAway(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Away
	if b.tt.HasText(w.Now) || b.tt.HasText(w.Back) {
		t.Fatal("shown without a leave")
	}
	b.d.Leave(&desk.Away{On: true, Days: "12月29日 – 1月5日", Rules: []string{"项目「星图」：问 顾言"}})
	b.settle()
	b.has(w.Now, "项目「星图」：问 顾言")
	b.click(w.End)
	if b.m.snap.Peek().Away != nil {
		t.Fatal("not ended")
	}
	b.d.Leave(afterwards())
	b.settle()
	b.has(w.Back, "导出接口每页给 50 条还是 100 条", "修好测试环境的登录报错", w.Undo+": 撤回那次提交")
	for _, x := range []string{"导出接口每页给 50 条还是 100 条", "登录页先用旧文案吗"} {
		if b.tt.Click(w.Change+" "+x) == nil {
			t.Errorf("%s can be changed", x)
		}
	}
	b.click(w.Change + " 埋点名要不要沿用旧的")
	if n := len(b.m.snap.Peek().Away.Decided); n != 2 {
		t.Fatalf("%d left", n)
	}
	b.click(w.Seen)
	if b.tt.HasText(w.Back) {
		t.Error("still there after it was seen")
	}
}

// Without a leave the Overview has what others decided, with their words, and
// what they said unasked can be changed after it began.
func TestLately(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Away
	if b.tt.HasText(w.Lately) {
		t.Fatal("shown with nothing in it")
	}
	done := desk.Settled{ID: "s1", Text: "把 2.4 发到生产", Who: "顾言", At: time.Now(), Answer: "yes", Said: "测完没问题就发", Begun: true, Change: true, Unasked: true, Undo: "发回 2.3", Met: "测试都过了", Done: time.Now(), Result: "登录故障解决了"}
	b.d.Lately(done)
	b.settle()
	b.has(w.Lately, "登录故障解决了", w.DoneAt(done.Done.Format("15:04")), "把 2.4 发到生产", w.Undo+": 发回 2.3", w.Met+": 测试都过了")
	if !b.tt.HasText(w.Unasked("顾言")) || !b.tt.HasText("测完没问题就发") || b.tt.HasText(w.Back) {
		t.Error("their words are missing, or it speaks of a leave")
	}
	b.click(w.Change + " 把 2.4 发到生产")
	if len(b.m.snap.Peek().Lately) != 0 {
		t.Error("still there after it was changed")
	}
	b.d.Lately(done)
	b.settle()
	b.click(w.Seen)
	if b.tt.HasText(w.Lately) {
		t.Error("still there after it was seen")
	}
}

func TestAwayMore(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.alter(func(x *desk.Snapshot) {
		x.Away = afterwards()
		for i := range 6 {
			x.Away.Did = append(x.Away.Did, desk.Deed{Text: "第 " + string(rune('A'+i)) + " 步", Undo: "改回去", By: "星图登录", At: time.Now()})
		}
	})
	if b.tt.HasText("第 F 步") {
		t.Error("all of them at once")
	}
	b.click(b.m.T.Away.More(2))
	b.has("第 E 步", "第 F 步")
}

func TestAwayShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, dark := range []bool{false, true} {
		b := open(t, demo.Normal, pageHome)
		b.tt = ui.NewTester(b.m.Main, 1080, 1300)
		b.tt.SetDark(dark)
		b.alter(func(x *desk.Snapshot) { x.Away = afterwards() })
		b.settle()
		shoot(t, dir+map[bool]string{false: "/away.png", true: "/away-dark.png"}[dark], b.tt.Image())
	}
}
