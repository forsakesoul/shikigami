package view

import (
	"context"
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

// taker writes down what it is told to do.
type taker struct {
	desk.Service
	did []desk.Action
}

func (x *taker) Do(_ context.Context, a desk.Action) (*desk.Question, error) {
	x.did = append(x.did, a)
	return nil, nil
}

// One with nothing to answer is taken off the list; one that the AI's own
// check stopped is not.
func TestSeenWait(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	x := &taker{Service: b.m.svc}
	b.m.svc = x
	seen := b.m.T.Board.Seen
	if b.tt.HasText(seen) {
		t.Error("a stopped session can be put aside")
	}
	b.alter(func(x *desk.Snapshot) {
		x.Awaits = []desk.Halted{{ID: "s9", Name: "分页", Text: "有空时做一下"}}
	})
	b.click(seen + " 分页")
	if len(x.did) != 1 || x.did[0].Do != desk.SeenWait || x.did[0].ID != "s9" {
		t.Errorf("%+v", x.did)
	}
}

// What Rex did not switch to is found by its window and its place there.
func TestShut(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.m.fail(&desk.Shut{Window: "工作", Tab: 5, Name: "分页"})
	b.has("在 Rex 的窗口「工作」里，第 5 个标签「分页」", b.m.T.Blocked)
	if got := b.m.T.Board.Where("", 2, ""); got != "在 Rex 里，第 2 个标签" {
		t.Error(got)
	}
}
