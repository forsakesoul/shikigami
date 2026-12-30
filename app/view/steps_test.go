package view

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestSteps(t *testing.T) {
	old := stepEvery
	stepEvery = 100 * time.Millisecond
	t.Cleanup(func() { stepEvery = old })
	b := open(t, demo.Normal, pageSettings)
	const app = desk.DingTalk
	a, w := b.m.T.Apps, b.m.T.Apps.Steps
	now := func(step string) {
		t.Helper()
		b.settleFor(20 * time.Millisecond)
		if got := b.d.Asked(); got[len(got)-1] != step {
			t.Fatalf("asked %v, want %s last", got, step)
		}
	}
	put := func(field, key string) {
		t.Helper()
		if err := b.tt.Click(field); err != nil {
			t.Fatal(err)
		}
		b.tt.Type(key)
		b.settle()
	}
	b.m.connect(app)
	b.settle()
	b.has(w.Title(b.m.appName(app)), w.Agree)
	now("start")

	b.click(w.Agree)
	b.has(a.Join.Safe, "example.com")
	if x, ok := b.tt.AccessNamed("Key"); !ok || !x.Password {
		t.Errorf("shows a secret: %+v", x)
	}
	put("ID", "12")
	b.click(w.Next) // one is empty yet
	now("agree")
	put("Key", "wrong")
	b.click(w.Next)
	b.has(b.m.T.Failed) // and the fields keep what was typed
	put("Key", "er")
	b.click(w.Next)
	// It waits, shows one code after the other, and says that it took too long.
	deadline := time.Now().Add(10 * time.Second)
	for !slices.Contains(b.tt.Texts(), w.Again) {
		if time.Now().After(deadline) {
			t.Fatal(b.tt.Texts(), b.d.Asked())
		}
		b.settleFor(50 * time.Millisecond)
	}
	for _, s := range b.tt.Texts() {
		if strings.Contains(s, "wronger") {
			t.Errorf("%q shows the key", s)
		}
	}
	if got := strings.Join(b.d.Asked(), " "); got != "start agree key key wait scan scan scan" {
		t.Error(got)
	}
	b.click(w.Again)
	b.click(w.Agree)
	put("ID", "12")
	put("Key", "right")
	b.click(w.Next)
	for b.m.steps.Peek() != nil && time.Now().Before(deadline) {
		b.settleFor(50 * time.Millisecond)
	}
	now("scan") // nothing is left to stop

	// It is let go of in the same window.
	b.m.connect(app)
	b.settle()
	b.has(a.On, w.Cut)
	b.click(w.Cut)
	if b.m.steps.Peek() != nil {
		t.Error("stays open")
	}

	// Whoever closes it ends what was begun, and nothing is asked for any more.
	b.m.connect(app)
	b.settle()
	b.click(w.Agree)
	b.click(b.m.T.Cancel)
	now("stop")
	b.settleFor(3 * stepEvery)
	now("stop")
}
