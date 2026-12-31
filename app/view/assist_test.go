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
	if a.Do == desk.Say || a.Do == desk.Hear {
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
		e("q1", "8", "done", desk.Outcome{Kind: "app", Apps: []desk.App{desk.Telegram}, Is: "none"}, desk.Outcome{Kind: "state", Is: "off", Act: "cover", Things: []desk.Whom{y}, State: "open", Trial: true}, desk.Outcome{Kind: "state", Is: "session", By: "Atlas", Things: []desk.Whom{x}}),
		e("q2", "9", "done", desk.Outcome{Kind: "app", Apps: []desk.App{desk.Slack}, Is: "unlinked"}, desk.Outcome{Kind: "app", Apps: []desk.App{desk.WhatsApp}, Is: "some", Total: 1, Things: []desk.Whom{x}, Why: "signin"}, desk.Outcome{Kind: "missing", Act: "covered", Name: "Lin", Apps: []desk.App{desk.Telegram, desk.Slack}, Silent: []desk.App{desk.Slack}}, desk.Outcome{Kind: "which"}),
		e("q3", "10", "done", desk.Outcome{Kind: "day", Day: "yesterday", Total: 1, Ref: "2026-12-30", Rows: []desk.Row{{Title: "Atlas", Line: "Shipped", State: "done", App: desk.Slack}}}, desk.Outcome{Kind: "due", Total: 1, Rows: []desk.Row{{Title: "Lin", Line: "Atlas", At: at}}}, desk.Outcome{Kind: "matter", Name: "Atlas", Text: "It shipped.", Rows: []desk.Row{{Kind: "matter", Ref: "m1", Title: "Atlas 2"}, {Kind: "session"}}}),
		e("q4", "11", "done", desk.Outcome{Kind: "person", Things: []desk.Whom{x}, By: "Atlas · PM", Is: "left"}, desk.Outcome{Kind: "help", Text: "Tap it.", Rows: []desk.Row{{Kind: "docs", Ref: "oncall.md#trial", Title: "Trial"}}}, desk.Outcome{Kind: "missing", Act: "matter", Name: "Lin"}, desk.Outcome{Kind: "missing", Act: "help"}),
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
			app := func(a desk.App) string { return b.m.T.Net.Apps[string(a)] }
			b.has(w.NoneIn(app(desk.Telegram)), w.Is["off"], w.Trial, w.BySession("Atlas"), w.NotLinked(app(desk.Slack)), w.SomeIn(app(desk.WhatsApp), 1), w.SignIn(app(desk.WhatsApp)),
				w.Unsure("Lin"), w.Silent(app(desk.Slack)), w.Again, w.Newer, w.WhichOne, w.Day["yesterday"](1), w.Due(1), "It shipped.", "Atlas 2", w.Left, "Trial", w.Missing["matter"]("Lin", ""), w.Missing["help"]("", ""))
			for _, x := range []string{"covered", "session", "yours", "stuck", "held", "off"} {
				if w.Is[x] == "" {
					t.Error(x)
				}
			}
			for _, x := range []string{"today", "yesterday", "week"} {
				if w.Day[x] == nil || w.Empty[x] == "" {
					t.Error(x)
				}
			}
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

// staged is a sentence with several things in it: under way, done, and with
// an app that did not answer.
func staged(b *bench) []desk.Spoken {
	c := b.m.chatOf("c1")
	x, birds := desk.Whom{ID: c.ID, App: c.App, Name: c.Name}, desk.Whom{ID: "tg-1", App: desk.Telegram, Name: "Birds"}
	ms := func(n int) *int { return &n }
	read, find := desk.Stage{Do: "read", N: 3, Ms: ms(6100)}, desk.Stage{Do: "find", App: desk.Telegram, Name: "Birds", Ms: ms(5900)}
	run := find
	run.Ms = nil
	slow := desk.Stage{Do: "find", App: desk.Slack, Name: "Birds", Ms: ms(15000), Late: true}
	waits, state := desk.Outcome{Kind: "waiting", Of: []string{"A 1"}, Total: 1, Things: []desk.Whom{x}}, desk.Outcome{Kind: "state", Of: []string{"B 1", "B 2"}, Is: "off", Act: "cover", State: "open", Things: []desk.Whom{birds}}
	page := desk.Outcome{Kind: "page", Of: []string{"C 1"}, Name: "C 1", Apps: []desk.App{desk.Telegram}}
	return []desk.Spoken{
		{ID: "s1", Said: "A 1 B 1 C 1", State: "working", At: time.Now().Add(-12 * time.Second), Steps: []desk.Stage{read, run}, Parts: []desk.Outcome{waits}},
		{ID: "s2", Said: "A 1 B 1 C 1", State: "done", At: time.Now().Add(-time.Minute), Steps: []desk.Stage{read, find}, Took: 12300, Parts: []desk.Outcome{waits, state, page}},
		{ID: "s3", Said: "B 1", State: "done", At: time.Now(), Steps: []desk.Stage{slow}, Took: 15000, Parts: []desk.Outcome{{Kind: "missing", Act: "covered", Name: "Birds", Silent: []desk.App{desk.Slack}}}},
		{ID: "s4", Said: "A 1 B 1 C 1", State: "done", At: time.Now(), Took: 9000, Parts: []desk.Outcome{
			{Kind: "state", Of: []string{"A 1", "B 1"}, Is: "off", Act: "cover", State: "open", Job: "1a2b3c4d", Reads: "group", Things: []desk.Whom{birds}},
			{Kind: "state", Of: []string{"C 1"}, Is: "session", By: "Route", Session: true, Open: "done", Things: []desk.Whom{birds}},
		}},
		{ID: "s5", Said: "A 1 B 1 C 1", State: "done", At: time.Now(), Parts: []desk.Outcome{
			{Kind: "state", Is: "session", By: "Route", Session: true, Job: "1a2b3c4d", Reads: "group", Things: []desk.Whom{birds}},
			{Kind: "work", Is: "working", By: "Route", Ref: "claude-aaaa0001", Things: []desk.Whom{birds}},
			{Kind: "work", Is: "done", By: "Route", Ref: "claude-aaaa0001", Text: "6 / 1", Things: []desk.Whom{birds}},
			{Kind: "work", Is: "needs", Text: "6 / 1", Things: []desk.Whom{birds}},
		}},
	}
}

// What is under way is shown with the cards that are there already; afterwards
// it is one line, which opens.
func TestAssistSteps(t *testing.T) {
	for _, small := range []bool{false, true} {
		b := (*bench)(nil)
		if small {
			b = phone(t, demo.Normal, pageAssist, "zh-Hans", Remote{})
		} else {
			b = open(t, demo.Normal, pageAssist)
		}
		w, only := b.m.T.Assist, func(i int) {
			b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: staged(b)[i : i+1]} })
		}
		only(0)
		b.has(w.Read(3), w.Find("Telegram", "Birds"), w.SoFar(12), "A 1", b.m.T.Waits.Many(1))
		only(1)
		b.has(w.Took(12), "B 1 · B 2", w.Is["off"], "C 1", w.InApp("Telegram"))
		if b.tt.HasText(w.Read(3)) {
			t.Error("open by itself")
		}
		b.click(w.Took(12))
		b.has(w.Read(3), w.Secs(6))
		only(2)
		b.has(w.Took(15), w.Unsure("Birds"), w.Silent("Slack"))
		if b.tt.HasText(w.Missing["covered"]("Birds", "")) {
			t.Error("said that there is none")
		}
		link, was := "", openLink
		openLink = func(url string) { link = url }
		only(1)
		b.click(w.ToApp("Telegram"))
		openLink = was
		if link != "tg://" {
			t.Error(link)
		}
		phoneOff()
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
		b.tells(map[string]string{"zh-Hans": "苏木接管了么", "en": "Is " + b.m.chatOf("c3").Name + " covered?", "ja": b.m.chatOf("c3").Name + "に対応していますか？", "es": "¿Cubres a " + b.m.chatOf("c3").Name + "?"}[b.m.T.Locale])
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
			for i, e := range assistEntries(b)[6:10] {
				b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: []desk.Spoken{e}} })
				shoot(t, dir+"/assist-phone-q"+itoa(i+1)+"-"+tag+".png", b.tt.Image())
			}
			for i, e := range staged(b) {
				b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: []desk.Spoken{e}} })
				shoot(t, dir+"/steps-phone-"+itoa(i+1)+"-"+tag+".png", b.tt.Image())
			}
			b.m.KeptTalk = &memoryTalk{assistEntries(b)[10:], time.Now()}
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
		b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: staged(b)[1:3]} })
		shoot(t, dir+"/steps-mac"+map[bool]string{true: "-dark"}[dark]+".png", b.tt.Image())
		b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: staged(b)[3:]} })
		shoot(t, dir+"/steps-mac-work"+map[bool]string{true: "-dark"}[dark]+".png", b.tt.Image())
	}
}

// An answer leads to what it is from, and to covering the one that was asked
// about; a phone has the words only.
func TestAnswers(t *testing.T) {
	b := open(t, demo.Normal, pageAssist)
	w := b.m.T.Assist
	b.tells("苏木接管了么")
	b.has(w.Is["off"])
	b.click(w.CoverIt + " 苏木")
	b.has("接管「苏木」？")
	if b.state("o1") != "" {
		t.Fatal("covered without a yes")
	}
	link := ""
	was := openLink
	openLink = func(url string) { link = url }
	defer func() { openLink = was }()
	show := func() { b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Entries: assistEntries(b)[8:10]} }) }
	show()
	b.click("Trial")
	if link != repo+"/blob/main/docs/oncall.md#trial" {
		t.Error(link)
	}
	b.click("Atlas 2")
	if b.m.Page() != pageMemory {
		t.Error(b.m.Page())
	}
	b.m.Go(pageAssist)
	b.settle()
	b.click(w.Report)
	if b.m.Page() != pageDaily {
		t.Error(b.m.Page())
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
