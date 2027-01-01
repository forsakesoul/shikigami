package view

import (
	"bytes"
	"image"
	"image/png"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

type bench struct {
	*testing.T
	m    *Model
	d    *demo.Service
	tt   *ui.Tester
	todo chan func()
}

func open(t *testing.T, scene demo.Scene, page string) *bench {
	b := &bench{T: t, d: demo.New(scene, "zh-Hans"), todo: make(chan func(), 64)}
	b.d.Delay = 0
	b.m = NewModel(b.d, words.For("zh-Hans"), func(fn func()) { b.todo <- fn })
	b.m.Visit(page)
	b.m.chatTab.Set(1)                        // all chats
	b.m.MemoryList.Set(1)                     // around_test.go has the map
	b.tt = ui.NewTester(b.m.Main, 1080, 2800) // the page of dates has up to 24 hours
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	return b
}

// within opens a page, or one of the settings.
func within(t *testing.T, scene demo.Scene, page string) *bench {
	if shelfOf(page).id == "" {
		return open(t, scene, page)
	}
	b := open(t, scene, pageSettings)
	b.turn(page)
	return b
}

// turn goes to a page of the settings.
func (b *bench) turn(page string) {
	b.Helper()
	b.m.Visit(pageSettings)
	b.m.enter(page)
	b.settle()
}

// shoot writes a picture to look at.
func shoot(t *testing.T, path string, img image.Image) {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, b.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
}

// settle runs what the service posts until it is quiet: nothing came for a
// moment, and nothing of the app is still at work. On a slow machine what was
// begun may not even have had its turn by then.
func (b *bench) settle() {
	b.Helper()
	until := time.Now().Add(5 * time.Second)
	for {
		select {
		case fn := <-b.todo:
			fn()
			b.tt.Frame()
		case <-time.After(60 * time.Millisecond):
			at := working()
			if len(b.todo) > 0 {
				continue // it was done just now
			}
			if at != "" && time.Now().Before(until) {
				continue
			}
			if at != "" {
				b.Logf("not quiet after 5 s: %s", at)
			}
			b.tt.Advance(300 * time.Millisecond)
			// What was drawn just now can have begun something of its own.
			if (len(b.todo) > 0 || working() != "") && time.Now().Before(until) {
				continue
			}
			return
		}
	}
}

// working is a goroutine of the app that runs or could, or "". One that waits
// for a message or for a time is not: that is what settleFor is for.
func working() string {
	buf := make([]byte, 1<<20)
	for n := runtime.Stack(buf, true); ; n = runtime.Stack(buf, true) {
		if n < len(buf) {
			buf = buf[:n]
			break
		}
		buf = make([]byte, 2*len(buf))
	}
	all := strings.Split(string(buf), "\n\n")
	for _, g := range all[1:] { // the first is this one
		_, state, _ := strings.Cut(g, "[")
		state, _, _ = strings.Cut(state, "]")
		state, _, _ = strings.Cut(state, ",") // "select, 2 minutes"
		switch strings.TrimSuffix(state, " (scan)") {
		case "chan receive", "chan send", "select", "sleep", "IO wait", "sync.Cond.Wait", "sync.WaitGroup.Wait":
			continue
		}
		if strings.Contains(g, "shikigami/app/") {
			return g
		}
	}
	return ""
}

// What is still being worked out is waited for, however long the machine
// takes for it.
func TestSettleWaits(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	came := false
	go func() {
		for end := time.Now().Add(300 * time.Millisecond); time.Now().Before(end); {
		}
		b.m.post(func() { came = true })
	}()
	b.settle()
	if !came {
		t.Fatal("went on before it was there")
	}
}

// settleFor waits first for what starts after a while.
func (b *bench) settleFor(d time.Duration) {
	time.Sleep(d)
	b.settle()
}

func (b *bench) click(s string) {
	b.Helper()
	if err := b.tt.Click(s); err != nil {
		b.Fatalf("%v; shown: %q", err, b.tt.Texts())
	}
	b.settle()
}

func (b *bench) state(id string) desk.State { return b.m.chatOf(id).State }

func TestEveryPage(t *testing.T) {
	for _, scene := range demo.Scenes {
		for _, page := range []string{pageHome, pageAssist, pageDaily, pageChats, pageSessions, pageMail, pageDouyin, pageFront, pagePeople, pageTodos, pageDates, pageMemory, pageHandover, pageTools, pageSettings} {
			t.Run(string(scene)+"/"+page, func(t *testing.T) {
				b := open(t, scene, page)
				if page == pagePeople && scene == demo.Normal {
					b.click(b.m.T.Net.Sources)
				}
				if u := b.tt.Untracked(); len(u) > 0 {
					t.Errorf("read once and never again: %v", u)
				}
			})
		}
	}
}

func TestSwitchOffAndOn(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.choose("林知夏", b.m.T.Cover)
	if b.state("c1") != desk.Held {
		t.Fatal(b.state("c1"))
	}
	b.choose("林知夏", b.m.T.Cover)
	if b.state("c1") != desk.Covered || b.m.question.Peek() != nil {
		t.Fatal(b.state("c1"), b.m.question.Peek())
	}
}

// waits shows the list of those who wait.
func (b *bench) waits() {
	b.m.chatTab.Set(0)
	b.m.spot.Set(spotWaits)
	b.settle()
}

// choose picks an item of the menu of a chat.
func (b *bench) choose(name, item string) {
	b.Helper()
	b.click(b.m.T.More + " " + name)
	if err := b.tt.ChooseMenuItem(item); err != nil {
		b.Fatal(err)
	}
	b.settle()
}

// A chat that no AI was ever in can be shut as well. It stays in the list, and letting AI in again does not cover it.
func TestKeepOut(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.choose("苏木", b.m.T.KeepOut)
	if b.state("o1") != desk.Held || b.m.question.Peek() != nil {
		t.Fatal(b.state("o1"), b.m.question.Peek())
	}
	b.has(b.m.T.Talks.Paused)
	b.choose("苏木", b.m.T.KeepOut)
	if b.state("o1") != "" {
		t.Fatal(b.state("o1"))
	}
}

// Covering a new chat asks first, and nothing changes without the yes.
func TestCoverAsks(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.choose("苏木", b.m.T.Cover)
	if !b.tt.HasText("接管「苏木」？") || b.state("o1") != "" {
		t.Fatalf("not asked first: %v %q", b.m.question.Peek(), b.tt.Texts())
	}
	b.click("取消")
	b.choose("苏木", b.m.T.Cover)
	b.tt.Key(0, ui.KeyEscape)
	b.settle()
	if b.m.question.Peek() != nil || b.state("o1") != "" {
		t.Error("covered after Escape")
	}
}

// Return on a question just opened is not a yes.
func TestReturnDoesNotAgree(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.click("同意…")
	b.tt.Key(0, ui.KeyEnter)
	b.settle()
	if n := len(b.m.snap.Peek().Asks); n != 6 {
		t.Fatalf("%d requests left", n)
	}
	b.click("同意…")
	b.click("同意")
	if n := len(b.m.snap.Peek().Asks); n != 5 {
		t.Fatalf("%d requests left", n)
	}
}

// A chat that gets no answers now says so, and Resume is in the row.
func TestStopped(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	c := b.m.chatOf("c9")
	if answered(c) || !stopped(c) || c.Until.IsZero() {
		t.Fatalf("%+v", c)
	}
	b.has(b.m.T.YoursUntil(c.Until))
	b.click(b.m.T.Resume + " " + c.Name)
	if b.state("c9") != desk.Covered || b.m.question.Peek() != nil {
		t.Fatal(b.state("c9"), b.m.question.Peek())
	}
	for _, x := range []struct {
		c    desk.Chat
		stop bool
	}{
		{desk.Chat{ID: "x", State: desk.Covered}, false},
		{desk.Chat{ID: "x", State: desk.Held}, true},
		{desk.Chat{ID: "x", State: desk.Off}, false},
		{desk.Chat{ID: "x", State: desk.Stuck, Reason: desk.ReasonChecks}, true},
		{desk.Chat{ID: "x", State: desk.Stuck, Reason: desk.ReasonUnread}, false},
		{desk.Chat{ID: "x", State: desk.Stuck, Reason: desk.ReasonOffline}, false},
	} {
		if stopped(x.c) != x.stop {
			t.Errorf("%+v", x.c)
		}
	}
}

// The menu of a chat leads to the session that answers there, on the Mac.
func TestChatSession(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	w := b.m.T
	c := b.m.chatOf("c2")
	b.has(w.Talks.Careful+" · "+c.SessionName, w.Talks.Closed(b.m.chatOf("c8").SessionName))
	b.choose(c.Name, w.OpenSession)
	b.click(w.Talks.Reopen + " " + b.m.chatOf("c8").Name)
	offers := func(id, item string) bool {
		b.click(w.More + " " + b.m.chatOf(id).Name)
		err := b.tt.ChooseMenuItem(item)
		if err != nil {
			b.tt.Key(0, ui.KeyEscape)
		}
		b.settle()
		return err == nil
	}
	// Nobody wrote there yet: a session can be had all the same.
	if !offers("c6", w.NewSession) || offers("c2", w.NewSession) {
		t.Error("a new session is for those without one")
	}
}
