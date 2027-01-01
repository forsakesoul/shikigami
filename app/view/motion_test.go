package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"testing"
	"time"
)

func TestAccordionMotion(t *testing.T) {
	for _, reduced := range []bool{false, true} {
		open := ui.NewSignal(false)
		tt := ui.NewTester(func() {
			ui.Column().Children(func() {
				accordion(open.Get, func() { ui.Box().Style(s.Height(100), s.NoShrink(true)) })
				ui.Text("next")
			})
		}, 320, 240)
		t.Cleanup(tt.Close)
		tt.SetReduceMotion(reduced)
		y := func() float32 {
			r, ok := tt.Find("next")
			if !ok {
				t.Fatal("missing next row")
			}
			return r.Y
		}
		start := y()
		open.Set(true)
		tt.Frame()
		tt.Advance(50 * time.Millisecond)
		mid := y()
		tt.Advance(300 * time.Millisecond)
		end := y()
		if end-start != 100 || (reduced && mid != end) || (!reduced && (mid <= start || mid >= end)) {
			t.Errorf("reduced=%t: positions %v, %v, %v", reduced, start, mid, end)
		}
		open.Set(false)
		tt.Frame()
		tt.Advance(300 * time.Millisecond)
		if y() != start {
			t.Error("detail still occupies space")
		}
	}
}
