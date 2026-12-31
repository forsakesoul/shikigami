package view

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// A kind of work is agreed to after its text was shown, and taken back in the
// list of what holds.
func TestShare(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Same
	if b.tt.HasText(w.Give) {
		t.Fatal("offered where the session did not propose it")
	}
	b.d.Offer("a1", desk.Routine{Project: "星图", Text: "部署测试环境"})
	b.settle()
	b.click(w.Give)
	b.has(w.Title, w.Sub, "星图", w.Now)
	asks := len(b.m.snap.Peek().Asks)
	x := b.m.sharing.Peek()
	if x == nil || x.work.Peek() != "部署测试环境" || x.days.Peek() != 0 {
		t.Fatalf("%+v", x)
	}
	x.work.Set("部署测试环境，再删旧数据")
	b.click(w.Yes)
	b.settle()
	b.has(w.Never)
	x.work.Set("只部署测试环境")
	b.d.Stranger = true
	b.click(w.Yes)
	b.settle()
	b.has(w.NotYou, w.Now)
	if len(b.m.snap.Peek().Asks) != asks {
		t.Fatal("agreed to without proof")
	}
	b.d.Stranger = false
	b.click(w.Yes)
	b.settle()
	if b.m.sharing.Peek() != nil || b.tt.HasText(w.Give) {
		t.Error("the question is still there")
	}
	b.m.Go(pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 6000)
	b.settle()
	b.has(w.Row, "星图 · 只部署测试环境")
	b.click(b.m.T.Allowed.End + " " + w.Row)
	b.settle()
	if b.tt.HasText(w.Row) {
		t.Error("not taken back")
	}
}

// Only the window of the Mac itself offers a yes of this kind.
func TestShareOnlyHere(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	a := desk.Ask{ID: "a1", Same: desk.Routine{Project: "x", Text: "y"}}
	if !b.m.canShare(a) || b.m.canShare(desk.Ask{ID: "a1"}) {
		t.Error("offered in the wrong place")
	}
}

func TestShareUntil(t *testing.T) {
	now := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)
	for i, days := range []int{1, 3, 7} {
		if got := shareUntil(now.Add(23*time.Hour), i); !got.Equal(now.AddDate(0, 0, days)) {
			t.Error(i, got)
		}
		if shareUntil(now, i).Sub(now) > 7*24*time.Hour {
			t.Error("longer than the service takes")
		}
	}
}
