package view

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) tells(text string) { b.m.tell(text); b.settle() }

func (b *bench) lastSaid() desk.Spoken {
	b.Helper()
	l := b.m.snap.Peek().Talk.Entries
	if len(l) == 0 {
		b.Fatal("nothing was said")
	}
	return l[len(l)-1]
}

// The Mac and the phone show the same conversation, and the same buttons.
func TestAssist(t *testing.T) {
	for _, small := range []bool{false, true} {
		b := (*bench)(nil)
		if small {
			b = phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
			b.click("助手")
		} else {
			b = open(t, demo.Normal, pageAssist)
		}
		w := b.m.T.Assist
		b.has(w.Hello)
		b.click("谁在等我")
		b.has(b.m.T.Waits.Many(4), "周六徒步还去不去，我好订车")
		b.click(b.m.T.Waits.Skip + " " + b.m.snap.Peek().Waiting[0].Name)
		b.has(w.Gone)
		b.tells("停止接管 林知夏")
		b.has(w.Did["hold"]("林知夏"))
		if b.state("c1") != desk.Held {
			t.Fatal(b.state("c1"))
		}
		b.click(b.m.T.Undo + " " + w.Did["hold"]("林知夏"))
		b.has(w.Undone)
		if b.state("c1") != desk.Covered {
			t.Fatal(b.state("c1"))
		}
		b.tells("接管 苏木")
		b.has("接管「苏木」？")
		if b.state("o1") != "" {
			t.Fatal("covered without a yes")
		}
		b.click("接管")
		b.has(w.Did["cover"]("苏木"))
		if b.state("o1") != desk.Covered {
			t.Fatal(b.state("o1"))
		}
		if small {
			phoneOff()
		}
	}
}

func phoneOff() { onPhone = false }

// An older shikigami has none: no page, and the tabs of a phone stay right.
func TestNoAssist(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.alter(func(s *desk.Snapshot) { s.Talk = nil })
	for _, p := range b.m.Places() {
		if p.ID == pageAssist {
			t.Error("in the sidebar")
		}
	}
	p := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
	p.alter(func(s *desk.Snapshot) { s.Talk = nil })
	if p.tt.HasText("助手") {
		t.Error("in the tabs")
	}
	p.click("设置")
	if got := p.m.page.Peek(); got != pageSettings {
		t.Error(got)
	}
}

type memoryTalk struct {
	list []desk.Spoken
	at   time.Time
}

func (k *memoryTalk) Load() ([]desk.Spoken, time.Time)      { return k.list, k.at }
func (k *memoryTalk) Save(list []desk.Spoken, at time.Time) { k.list, k.at = list, at }
func (k *memoryTalk) Clear()                                { *k = memoryTalk{} }

// Without the Mac a phone shows what was said, with nothing to press.
func TestAssistWithoutTheMac(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{Forget: func() error { return nil }, Changed: func() {}})
	kept := &memoryTalk{}
	b.m.KeptTalk = kept
	b.tells("停止接管 林知夏")
	if len(kept.list) != 1 {
		t.Fatal(kept.list)
	}
	b.d.Show(demo.Failed)
	b.settle()
	b.click("助手")
	w := b.m.T.Assist
	b.has(w.Old(b.m.T.Ago(0)), w.Did["hold"]("林知夏"))
	n := len(b.m.outbox.Peek())
	_ = b.tt.Click("谁在等我")
	_ = b.tt.Click(b.m.T.Undo + " " + w.Did["hold"]("林知夏"))
	b.settle()
	if len(b.m.outbox.Peek()) != n || b.m.snap.Peek().Talk.Entries[0].Parts[0].Undo != "can" {
		t.Error("something to press")
	}
	b.m.unpair()
	if !kept.at.IsZero() || b.m.talks() && b.m.phase.Peek() == failed && b.m.snap.Peek().Talk == nil {
		t.Error("kept after unpairing")
	}
}

// deaf loses what is said until it hears again.
type deaf struct {
	*demo.Service
	off bool
	ids []string
}

func (d *deaf) Do(ctx context.Context, a desk.Action) (*desk.Question, error) {
	if a.Do == desk.Say {
		d.ids = append(d.ids, a.ID)
		if d.off {
			return nil, errors.New("offline")
		}
	}
	return d.Service.Do(ctx, a)
}

// What did not get there stays, and goes out again only when the user says so,
// as the same sentence.
func TestUnsent(t *testing.T) {
	b := open(t, demo.Normal, pageAssist)
	d := &deaf{Service: b.d, off: true}
	b.m.svc = d
	w := b.m.T.Assist
	b.tells("全部暂停")
	b.has(w.Unsent, "全部暂停")
	b.settle()
	if b.m.snap.Peek().Paused || len(d.ids) != 1 {
		t.Fatal("sent by itself")
	}
	d.off = false
	b.click(w.SendAgain)
	if !b.m.snap.Peek().Paused || len(d.ids) != 2 || d.ids[0] != d.ids[1] || len(b.m.outbox.Peek()) != 0 || b.lastSaid().Said != "全部暂停" {
		t.Fatal(b.m.snap.Peek().Paused, d.ids, b.m.outbox.Peek())
	}
}

func assistEntries(b *bench) []desk.Spoken {
	c, o := b.m.chatOf("c1"), b.m.chatOf("c2")
	x, y := desk.Whom{ID: c.ID, App: c.App, Name: c.Name}, desk.Whom{ID: o.ID, App: o.App, Name: o.Name}
	at := time.Now().Add(-time.Minute)
	e := func(id, said, state string, parts ...desk.Outcome) desk.Spoken {
		return desk.Spoken{ID: id, Said: said, State: state, At: at, Parts: parts}
	}
	return []desk.Spoken{
		e("e1", "1", "done", desk.Outcome{Kind: "covered", Total: 12, Things: []desk.Whom{x, y}, Apps: []desk.App{desk.WeChat}, Paused: true}, desk.Outcome{Kind: "waiting"}, desk.Outcome{Kind: "covered"}),
		e("e2", "2", "done", desk.Outcome{Kind: "pick", Act: "hold", Name: "Lin", Things: []desk.Whom{x, y}, State: "yes", Pick: 2}, desk.Outcome{Kind: "did", Act: "hold", Things: []desk.Whom{y}, Undo: "moved"}),
		e("e3", "3", "done", desk.Outcome{Kind: "already", Act: "pause"}, desk.Outcome{Kind: "nobody", Act: "hold", Name: "Lin"}, desk.Outcome{Kind: "failed", Act: "hold", Things: []desk.Whom{x}}, desk.Outcome{Kind: "page"}, desk.Outcome{Kind: "later"}),
		e("e4", "4", "done", desk.Outcome{Kind: "unclear"}, desk.Outcome{Kind: "unclear", Why: "quota"}, desk.Outcome{Kind: "unclear", Why: "slow"}, desk.Outcome{Kind: "something new"}),
		e("e5", "5", "lost"), e("e6", "6", "working"),
		e("e7", "7", "done", desk.Outcome{Kind: "ask", Act: "cover", Things: []desk.Whom{y}, State: "late"}, desk.Outcome{Kind: "ask", Act: "cover", Things: []desk.Whom{y}, State: "open"}),
	}
}

// Every kind of answer has its words in every language.
func TestAssistWords(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageAssist, tag, Remote{})
			b.tt = ui.NewTester(func() { b.m.Phone(Remote{Mac: func() string { return "Studio" }}) }, 390, 4000)
			b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: assistEntries(b)} })
			w := b.m.T.Assist
			b.has(w.CoveredN(12), w.More(10), w.AllIn[desk.WeChat], w.WhilePaused, w.None, w.Which("Lin"), w.Moved, w.Already["pause"](""), w.Nobody("Lin"), w.Failed, w.Page, w.Later, w.Unclear, w.Instead, w.Lost, w.Working, w.Late)
			if tag != "zh-Hans" {
				if f := b.foreign(tag); len(f) > 0 {
					t.Errorf("in Chinese: %q", f)
				}
			}
			for _, act := range []string{"hold", "cover", "pause", "resume", "skip"} {
				if w.Did[act] == nil || act != "skip" && w.Already[act] == nil {
					t.Error(act)
				}
			}
		})
	}
}

func TestAssistShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	play := func(b *bench) {
		w, name := b.m.T.Assist, b.m.chatOf("c1").Name
		b.tells(w.Ask[0])
		b.tells(strings.ReplaceAll(map[string]string{"zh-Hans": "停止接管 X", "en": "Stop covering X", "ja": "Xさんの対応を止めて", "es": "Deja de cubrir a X"}[b.m.T.Locale], "X", name))
	}
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageAssist, tag, Remote{})
			shoot(t, dir+"/assist-phone-hello-"+tag+".png", b.tt.Image())
			play(b)
			shoot(t, dir+"/assist-phone-"+tag+".png", b.tt.Image())
			b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: assistEntries(b)[1:4]} })
			shoot(t, dir+"/assist-phone-more-"+tag+".png", b.tt.Image())
			b.m.KeptTalk = &memoryTalk{assistEntries(b)[6:], time.Now()}
			b.m.phase.Set(failed)
			b.m.fault.Set(desk.Far)
			b.settle()
			shoot(t, dir+"/assist-phone-far-"+tag+".png", b.tt.Image())
			phoneOff()
		})
	}
	for _, dark := range []bool{false, true} {
		b := open(t, demo.Normal, pageAssist)
		b.tt = ui.NewTester(b.m.Main, 1080, 760)
		b.tt.SetDark(dark)
		play(b)
		shoot(t, dir+"/assist-mac"+map[bool]string{true: "-dark"}[dark]+".png", b.tt.Image())
	}
}

// What is said counts for the Mac that is looked at, and the reply names it.
func TestAssistOnAnotherMac(t *testing.T) {
	b, x := several(t, demo.Normal, "zh-Hans", demo.Normal)
	w, there := b.m.T.Assist, b.m.fars["a"].m
	held := func(m *Model) bool { return m.chatOf("c1").State == desk.Held }
	b.m.see("a")
	there.Go(pageAssist)
	b.settle()
	there.tell("停止接管 林知夏")
	b.settle()
	b.has(w.Did["hold"]("林知夏"), "在「Studio」上")
	if !held(there) || held(b.m) || len(b.m.snap.Peek().Talk.Entries) != 0 {
		t.Fatalf("held there %v, here %v, said here %v", held(there), held(b.m), b.m.snap.Peek().Talk.Entries)
	}
	b.click(b.m.T.Undo + " " + w.Did["hold"]("林知夏"))
	if held(there) {
		t.Error("not undone there")
	}
	b.m.see("")
	b.m.Go(pageAssist)
	b.settle()
	if b.tt.HasText("停止接管 林知夏") {
		t.Error("the conversation of the other Mac")
	}
	b.tells("停止接管 林知夏")
	b.has("在「Laptop」上")
	if !held(b.m) || held(there) {
		t.Errorf("held here %v, there %v", held(b.m), held(there))
	}
	// Two on call for one account: that is said here too, also after going on.
	twice := b.m.T.Macs.Twice(b.m.T.Net.Apps["lark"])
	b.has(twice)
	b.tells("全部暂停")
	if b.tt.HasText(twice) {
		t.Error("this one is paused")
	}
	b.tells("恢复值班")
	b.has(twice)
	if x.there["a"] == nil {
		t.Fatal("gone")
	}
	// Somebody with one Mac does not read its name.
	_ = x.Part("a")
	b.settle()
	if b.tt.HasText("在「Laptop」上") {
		t.Error("names the only Mac")
	}
}
