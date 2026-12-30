package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestBoard(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.has("手上的事", "银行流水的字段对一遍", "对方已经回了", "「导出接口分页」被 AI 自己的检查拦下，要你在它的标签里说一句")
	b.alter(func(x *desk.Snapshot) { x.Board[0].Progress = "回复 未知" })
	b.has("回复 未知")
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
