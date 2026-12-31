package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// At the end of the first use a draft can be looked at, and not sent.
func TestTryOne(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	show := func(x desk.Sample) {
		b.alter(func(s *desk.Snapshot) { s.First, s.Try = "done", &x })
		b.settle()
	}
	w := b.m.T.First
	show(desk.Sample{State: "look"})
	b.has(w.Try, w.TryLook)
	x := desk.Sample{State: "ready", Name: "Lin", App: desk.Lark, At: b.d.Now(), Text: "When do we meet?"}
	show(x)
	b.has(w.TryDo, x.Text)
	x.State = "reading"
	show(x)
	b.has(w.TryRead)
	x.State = "writing"
	show(x)
	b.has(w.TryBusy)
	x.Slow = true
	show(x)
	b.has(w.TrySlow)
	x.State, x.Slow, x.Draft = "draft", false, "At three"
	show(x)
	b.has(w.TryDraft, x.Draft, w.TryNext)
	if b.tt.HasText(b.m.T.Waits.Send) {
		t.Error("a first draft can be sent")
	}
	x.Draft, x.Why = "", "only you know"
	show(x)
	b.has(dotted(w.TryNone, x.Why))
	x.Trouble = "ai"
	show(x)
	b.has(w.TryFail, w.TryAgain)
	show(desk.Sample{State: "ready", Made: true, Text: "Thursday?"})
	b.has(w.TryMade, w.TryDo)
}
