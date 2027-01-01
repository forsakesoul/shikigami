package view

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestBoard(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.click(b.m.T.Board.OnOthers(1))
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

// What a session asked is answered from the list: one of its choices, or words.
// One that the AI's own check stopped has neither.
func TestSayWait(t *testing.T) {
	at := time.UnixMilli(1_790_000_000_123)
	asked := func(x *desk.Snapshot) {
		x.Asks, x.Board = nil, nil
		x.Awaits = []desk.Halted{{ID: "s9", Name: "分页", Text: "选一种", At: at, Can: true, Picks: "1. 按页\n2. 按游标"}}
	}
	b := open(t, demo.Normal, pageHome)
	x := &taker{Service: b.m.svc}
	b.m.svc = x
	b.alter(asked)
	w := b.m.T.Board
	b.has("1. 按页", "2. 按游标", w.Seen, b.m.T.GoTo)
	b.click("2. 按游标")
	want := desk.Action{Do: desk.SayWait, ID: "s9", Name: "分页", Tag: "1790000000123", Text: "2. 按游标"}
	if len(x.did) != 1 || x.did[0] != want {
		t.Fatalf("%+v", x.did)
	}
	b.settle()
	b.click(w.Send + " 分页")
	if len(x.did) != 1 {
		t.Fatal("sent nothing")
	}
	b.m.answer("tab:s9").Set(" 按页，每页 50 条 ")
	b.settle()
	if !b.m.Unsaved() {
		t.Error("an update would lose what is written")
	}
	b.click(w.Send + " 分页")
	b.settle()
	if len(x.did) != 2 || x.did[1].Text != "按页，每页 50 条" || b.m.answer("tab:s9").Peek() != "" {
		t.Fatalf("%+v", x.did)
	}
	b.alter(func(x *desk.Snapshot) {
		x.Blocked, x.Awaits = []desk.Halted{{ID: "s1", Name: "对账", Text: "跑一次", Can: true}}, nil
	})
	if b.tt.HasText(w.Send) {
		t.Error("a check of the AI can be answered from here")
	}
}

func TestSayWaitOnPhone(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
	b.alter(func(x *desk.Snapshot) {
		x.Awaits = []desk.Halted{{ID: "s9", Name: "分页", Text: "选一种", At: time.Now(), Can: true, Picks: "1. 按页\n2. 按游标"}}
	})
	b.has("1. 按页", "2. 按游标", b.m.T.Board.Send)
	if dir := os.Getenv("SHOTS"); dir != "" {
		shoot(t, dir+"/say-phone.png", b.tt.Image())
	}
}

func TestSayWaitShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range []string{"zh-Hans", "en", "ja", "es"} {
		for _, dark := range []bool{false, true} {
			b := open(t, demo.Normal, pageHome)
			b.speak(tag)
			b.alter(func(x *desk.Snapshot) {
				x.Awaits = []desk.Halted{{ID: "s9", Name: "分页", Text: "选一种分页，选完我接着写", At: time.Now(), Can: true, Picks: "1. 按页，和现在的列表一样\n2. 按游标，数据多也不慢"}}
			})
			b.tt.SetDark(dark)
			b.tt.Frame()
			shoot(t, fmt.Sprintf("%s/say-%s-%v.png", dir, tag, dark), b.tt.Image())
		}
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

func TestRequestActionsFollowWidth(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.d.Speak("es")
	b.m.Speak(words.For("es"))
	a := desk.Ask{ID: "release", From: "Publicar Starmap", Text: "Publicar Starmap v1.8.2 en producción.", At: time.Now(), CanOpen: true, CanLater: true}
	b.alter(func(x *desk.Snapshot) { x.Asks = []desk.Ask{a} })
	for _, width := range []float32{760, 1120} {
		b.tt.Resize(width, 900)
		b.settle()
		preview, ok := b.tt.Find(a.Text)
		agree, found := b.tt.Find(b.m.T.AgreeDots)
		if !ok || !found {
			t.Fatalf("missing preview or approval at width %v", width)
		}
		if below := agree.Y >= preview.Y+preview.H; below != (width == 760) {
			t.Errorf("width %v: preview %v, approval %v", width, preview, agree)
		}
	}
}
