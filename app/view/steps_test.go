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
	var pages []string
	copy, off := pasteboard(t, &pages)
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
	b.has(a.Join.Where, "example.com")
	if b.tt.HasText(w.Next) {
		t.Error("goes on before the page was opened")
	}
	b.click("example.com")
	b.click(w.Next)
	now("form")
	b.has(a.Join.Safe, w.Watching)
	// What does not belong here is not taken.
	copy("a private note")
	copy("123456789012")
	b.settle()
	if b.tt.HasText("a private note") || b.tt.HasText("123456789012") {
		t.Error("takes anything")
	}
	if x, ok := b.tt.AccessNamed("Key"); !ok || !x.Password {
		t.Errorf("shows a secret: %+v", x)
	}
	put("ID", "12")
	b.click(w.Next) // one is empty yet
	now("form")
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
	if got := strings.Join(b.d.Asked(), " "); got != "start agree form key key wait scan scan scan" {
		t.Error(got)
	}
	if off() != 0 {
		t.Error("still looks at what is copied")
	}
	b.click(w.Again)
	b.click(w.Agree)
	b.click("example.com")
	b.click(w.Next)
	// Both copied: it goes on without a click.
	copy(" 1234\n")
	b.settle()
	b.has("1234")
	now("form")
	copy("abcdefab")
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
	b.click("example.com")
	b.click(w.Next)
	b.click(b.m.T.Cancel)
	if off() != 0 || len(pages) != 3 {
		t.Errorf("%d still look at what is copied, opened %v", off(), pages)
	}
	now("stop")
	b.settleFor(3 * stepEvery)
	now("stop")
}

// pasteboard stands in for the one of the Mac: copy puts something there, and
// off counts who still looks.
func pasteboard(t *testing.T, pages *[]string) (copy func(string), off func() int) {
	page, watch, read := openPage, watchCopy, readCopy
	t.Cleanup(func() { openPage, watchCopy, readCopy = page, watch, read })
	on, next, text := map[int]func(){}, 0, ""
	openPage = func(url string) { *pages = append(*pages, url) }
	readCopy = func() string { return text }
	watchCopy = func(fn func()) func() {
		next++
		id := next
		on[id] = fn
		return func() { delete(on, id) }
	}
	return func(s string) {
		text = s
		for _, fn := range on {
			fn()
		}
	}, func() int { return len(on) }
}
