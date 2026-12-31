package view

import (
	"context"
	"errors"
	"runtime"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/pair"
	"github.com/leeguooooo/shikigami/app/words"
)

// phone opens the app as a phone shows it.
func phone(t *testing.T, scene demo.Scene, page, tag string, r Remote) *bench {
	return phoneWith(t, scene, page, tag, r, func(*Model) {})
}

func phoneWith(t *testing.T, scene demo.Scene, page, tag string, r Remote, set func(*Model)) *bench {
	d, h, st, n, sm := display, heading, strong, normal, small
	ForPhone()
	t.Cleanup(func() {
		onPhone = false
		display, heading, strong, normal, small = d, h, st, n, sm
	})
	b := &bench{T: t, d: demo.New(scene, tag), todo: make(chan func(), 64)}
	b.d.Delay = 0
	b.m = NewModel(b.d, words.For(tag), func(fn func()) { b.todo <- fn })
	b.m.page.Set(page)
	set(b.m)
	if r.Mac == nil {
		r.Mac = func() string { return "Studio" }
	}
	b.tt = ui.NewTester(func() { b.m.Phone(r) }, 390, 844)
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	return b
}

func TestPhonePages(t *testing.T) {
	for _, tag := range words.Tags {
		for _, scene := range demo.Scenes {
			for _, page := range phonePages {
				t.Run(tag+"/"+string(scene)+"/"+page, func(t *testing.T) {
					b := phone(t, scene, page, tag, Remote{})
					if u := b.tt.Untracked(); len(u) > 0 {
						t.Errorf("read once and never again: %v", u)
					}
					if tag != "zh-Hans" {
						if f := b.foreign(tag); len(f) > 0 {
							t.Errorf("in Chinese: %q", f)
						}
					}
				})
			}
		}
	}
}

// What the phone shows outside the app is what the Mac's island counts too: not
// what has time, or was put off.
func TestPhoneWaiting(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "en", Remote{})
	w, ok := b.m.Waiting()
	if !ok || len(w.IDs) == 0 || len(w.IDs) != len(w.Names) {
		t.Fatalf("waiting: %+v, %v", w, ok)
	}
	if slices.Contains(w.IDs, "a4") {
		t.Error("counts what has time")
	}
	if !slices.Contains(w.IDs, "a6") {
		t.Error("misses what cannot be undone")
	}
	if got, want := b.m.WaitingTitle(len(w.IDs)), b.m.T.Island.Wait(len(w.IDs)); got != want {
		t.Errorf("title %q, not %q", got, want)
	}
	// Nobody knows while the Mac is out of reach: what was said last stands.
	b.m.phase.Set(failed)
	b.m.fault.Set(desk.Stopped)
	if _, ok := b.m.Waiting(); ok {
		t.Error("says something without the Mac")
	}
	b.m.fault.Set(desk.Unpaired)
	if w, ok := b.m.Waiting(); !ok || len(w.IDs) > 0 {
		t.Error("stays after unpairing")
	}
}

// rest picks a setting of a chat on a phone, below the sessions that it can go to.
func (b *bench) rest(id, item string) {
	b.Helper()
	c := b.m.chatOf(id)
	b.click(b.m.T.Talks.Who(c.Name, b.m.calls(b.m.byOf(c), c)))
	b.tt.Advance(time.Second)
	b.click(b.m.T.More + " " + c.Name)
	if err := b.tt.ChooseMenuItem(item); err != nil {
		b.Fatal(err)
	}
	b.settle()
	b.tt.Advance(time.Second)
	b.settle()
}

func TestPhoneSwitches(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("no phone has its fonts, which move what is tapped here")
	}
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
	b.click("全部暂停")
	if !b.m.snap.Peek().Paused {
		t.Fatal("not paused")
	}
	b.click("同意…")
	b.click("同意")
	if n := len(b.m.snap.Peek().Asks); n != 5 {
		t.Fatalf("%d requests left", n)
	}
	b.click("对话")
	b.click("全部")
	b.rest("c1", b.m.T.Cover)
	if b.state("c1") != desk.Held {
		t.Fatal(b.state("c1"))
	}
}

const aLink = "shikigami-pair:tcomFwWCCcjS5nKNqAod034nWoJZW0LZqDhhC8U_dKdnDRYQ8uNGFpGQEu"

func TestJoin(t *testing.T) {
	var found func(string)
	stopped, changed := 0, 0
	answer := make(chan error)
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{
		Scan: func(fn func(string)) (show, stop func(), err error) {
			found = fn
			return func() {}, func() { stopped++ }, nil
		},
		Pair: func(_ context.Context, link string, code func(string)) error {
			code("123456")
			return <-answer
		},
		Changed: func() { changed++ },
	})
	b.m.fault.Set(desk.Unpaired)
	b.m.phase.Set(failed)
	b.settle()
	b.click("扫码")
	found("https://example.com")
	b.settle()
	if stopped != 0 {
		t.Fatal("took another code for ours")
	}
	found(aLink)
	b.settle()
	if stopped != 1 || !b.tt.HasText("123 456") {
		t.Fatalf("stopped %d, shown: %q", stopped, b.tt.Texts())
	}
	answer <- pair.ErrRefused
	b.settle()
	if changed != 0 || !b.tt.HasText(b.m.T.TurnedAway) {
		t.Fatalf("turned away: %q", b.tt.Texts())
	}
	b.click("扫码")
	found(aLink)
	b.settle()
	answer <- nil
	b.settle()
	if changed != 1 {
		t.Error("did not connect after pairing")
	}
}

// A link that was tapped outside pairs without another step, also when it is
// what starts the app.
func TestInvited(t *testing.T) {
	for _, early := range []bool{true, false} {
		asked := make(chan string, 4)
		b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{Pair: func(ctx context.Context, link string, code func(string)) error {
			asked <- link
			code("123456")
			<-ctx.Done()
			return ctx.Err()
		}})
		b.m.phase.Set(loading)
		b.settle()
		if early {
			b.m.Invite(aLink)
			b.settle()
		}
		b.m.fault.Set(desk.Unpaired)
		b.m.phase.Set(failed)
		b.settle()
		if !early {
			b.m.Invite(aLink)
			b.settle()
		}
		b.settle()
		if !b.tt.HasText("123 456") || len(asked) != 1 || <-asked != aLink {
			t.Fatalf("early %v, shown: %q", early, b.tt.Texts())
		}
	}
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{Pair: func(context.Context, string, func(string)) error { t.Error("paired again"); return nil }})
	b.m.Invite(aLink)
	b.settle()
	if !b.tt.HasText(b.m.T.AlreadyPaired("Studio")) {
		t.Errorf("already paired, shown: %q", b.tt.Texts())
	}
}

// Without a Mac there is made-up data to look at, and a way back.
func TestTry(t *testing.T) {
	asked := 0
	b := phone(t, demo.Failed, pageHome, "zh-Hans", Remote{
		Try: func() desk.Service {
			d := demo.New(demo.Normal, "zh-Hans")
			d.Delay = 0
			return d
		},
		Pair: func(ctx context.Context, _ string, _ func(string)) error { asked++; <-ctx.Done(); return ctx.Err() },
	})
	unpaired := func() {
		b.m.fault.Set(desk.Unpaired)
		b.m.phase.Set(failed)
		b.settle()
	}
	unpaired()
	real := b.m.svc
	b.click("先看看演示")
	b.has("演示数据，不会连接飞书或微信")
	b.click("全部暂停")
	if !b.m.snap.Peek().Paused {
		t.Fatal("nothing can be tried")
	}
	b.click("设置")
	if b.tt.HasText("已配对的 Mac") {
		t.Error("a Mac that is not there")
	}
	b.click("退出演示")
	if b.m.svc != real || b.m.Demo {
		t.Fatal("still made up")
	}
	unpaired()
	b.click("先看看演示")
	b.m.Invite(aLink)
	b.settle()
	unpaired()
	if asked != 1 {
		t.Errorf("a link opened meanwhile paired %d times", asked)
	}
}

// The Mac leads to the iPhone's app only while there is a public link.
func TestGetTheApp(t *testing.T) {
	defer func(was string) { words.TestFlight = was }(words.TestFlight)
	for _, link := range []string{"", "https://testflight.apple.com/join/Abc123"} {
		words.TestFlight = link
		b, _ := several(t, demo.Normal, "en")
		b.m.Phones.(*phones).now.Link = aLink
		b.m.Linked()
		b.settle()
		if got := b.tt.HasText(b.m.T.NoApp); got != (link != "") {
			t.Fatalf("link %q, offered: %v", link, got)
		}
		if link == "" {
			continue
		}
		b.click(b.m.T.NoApp)
		b.has(b.m.T.NoAppTitle)
		b.click(b.m.T.HaveApp)
		b.has(b.m.T.ScanTitle)
	}
}

func TestNoCamera(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "en", Remote{Scan: func(func(string)) (func(), func(), error) { return nil, nil, errors.New("no") }})
	b.m.fault.Set(desk.Unpaired)
	b.m.phase.Set(failed)
	b.settle()
	b.click("Scan")
	if !b.tt.HasText(b.m.T.NoCamera) {
		t.Errorf("shown: %q", b.tt.Texts())
	}
}

type phones struct {
	stranger bool // who sits there cannot prove that the Mac is theirs
	mu       sync.Mutex
	now      pair.Status
	m        *Model
	answered []bool
	admitted []string
	closed   int
	removed  string
}

func (p *phones) set(x pair.Status) {
	p.mu.Lock()
	p.now = x
	p.mu.Unlock()
	p.m.Linked()
}

func (p *phones) Status() pair.Status {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.now
}

func (p *phones) OpenLink(context.Context) error {
	p.set(pair.Status{Link: aLink})
	return nil
}

func (p *phones) CloseLink() {
	p.mu.Lock()
	p.closed++
	p.now.Link, p.now.Asking = "", nil
	p.mu.Unlock()
	p.m.Linked()
}

func (p *phones) Answer(_ string, yes bool) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.answered = append(p.answered, yes)
	return nil
}

func (p *phones) Admit(key string) error {
	p.mu.Lock()
	p.admitted = append(p.admitted, key)
	p.mu.Unlock()
	return p.Answer(key, true)
}

func (p *phones) Let(key string, all bool) error {
	p.mu.Lock()
	if all && p.stranger {
		p.mu.Unlock()
		return desk.ErrNotOwner
	}
	x := p.now
	x.Wants, x.Phones = "", slices.Clone(x.Phones)
	for i := range x.Phones {
		if x.Phones[i].Key == key {
			x.Phones[i].Scope, x.Phones[i].Agreed = 0, time.Time{}
			if all {
				x.Phones[i].Scope, x.Phones[i].Agreed = pair.Everything, time.Now()
			}
		}
	}
	p.mu.Unlock()
	p.set(x)
	return nil
}

func (p *phones) Seal(code string, yes bool) error {
	p.mu.Lock()
	x := p.now
	if x.Sealing == nil || x.Sealing.Code != code {
		p.mu.Unlock()
		return desk.ErrGone
	}
	if yes && p.stranger {
		p.mu.Unlock()
		return desk.ErrNotOwner
	}
	x.Phones = slices.Clone(x.Phones)
	for i := range x.Phones {
		if yes && x.Phones[i].Key == x.Sealing.Key {
			x.Phones[i].Seal = "s"
		}
	}
	x.Sealing = nil
	p.mu.Unlock()
	p.set(x)
	return nil
}

func (p *phones) Unseal(key string) error {
	p.mu.Lock()
	x := p.now
	x.Phones = slices.Clone(x.Phones)
	for i := range x.Phones {
		if x.Phones[i].Key == key {
			x.Phones[i].Seal = ""
		}
	}
	p.mu.Unlock()
	p.set(x)
	return nil
}

func (p *phones) NotNow(string) {
	p.mu.Lock()
	x := p.now
	x.Wants = ""
	p.mu.Unlock()
	p.set(x)
}

func (p *phones) Rename(name string) error {
	p.mu.Lock()
	p.now.Name = name
	p.mu.Unlock()
	p.m.Linked()
	return nil
}

func (p *phones) Remove(key string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.removed = key
	return nil
}
