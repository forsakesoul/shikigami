package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestBoard(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.has("手上的事", "银行流水的字段对一遍", "对方已经回了", "「导出接口分页」被 AI 自己的检查拦下，要你在它的标签里说一句")
	b.click("办完了 银行流水的字段对一遍")
	if n := len(b.m.snap.Peek().Board); n != 2 {
		t.Errorf("%d left", n)
	}
	b.alter(func(x *desk.Snapshot) { x.Board, x.Asks = nil, nil })
	if b.tt.HasText("手上的事") {
		t.Error("an empty board shows")
	}
	if b.tt.HasText(b.m.T.NothingWaits) {
		t.Error("a stopped session waits")
	}
}

// A session that ended its turn with a question for the user is listed with
// its own words, counts, and leads to its tab.
func TestAwaits(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.alter(func(x *desk.Snapshot) { x.Board, x.Asks, x.Blocked = nil, nil, nil })
	b.has(b.m.T.NothingWaits)
	b.alter(func(x *desk.Snapshot) {
		x.Awaits = []desk.Halted{{ID: "s3", Name: "导出接口分页", Text: "两种分页，选哪一种"}}
	})
	b.has("「导出接口分页」停在它的标签里等你", "两种分页，选哪一种")
	if b.tt.HasText(b.m.T.NothingWaits) {
		t.Error("it says that nothing waits")
	}
	if n := b.m.Glance().Asks; n != 1 {
		t.Errorf("%d count", n)
	}
	b.click(b.m.T.GoTo + " 导出接口分页")
}
