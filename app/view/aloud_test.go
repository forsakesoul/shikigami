package view

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// made is an Ear without a microphone: the test says what was heard.
type made struct {
	how      Hearing
	fetch    error
	told     func(Heard)
	on, asks bool // asks: the sound may go to Apple
	turn     int
	read     []Speech
	hushed   int
	last     []string
	fetched  int
}

func (e *made) Look(context.Context, string) (Hearing, error) { return e.how, nil }
func (e *made) Fetch(context.Context, string) error           { e.fetched++; return e.fetch }
func (e *made) Listen(_ string, apple bool, _ []string, told func(Heard)) {
	e.on, e.asks, e.told = true, apple, told
}
func (e *made) Fresh(turn int) { e.turn = turn }
func (e *made) Say(x Speech)   { e.read = append(e.read, x) }
func (e *made) Hush()          { e.hushed++ }
func (e *made) Settings()      {}
func (e *made) Stop(x Speech) {
	e.on = false
	if x.Text != "" {
		e.last = append(e.last, x.Text)
	}
}

// talking opens the assistant of a phone that has an ear, and shortens the pause.
func talking(t *testing.T, tag, how string) (*bench, *made) {
	was, idle := aloudPause, aloudIdle
	aloudPause = 30 * time.Millisecond
	t.Cleanup(func() { aloudPause, aloudIdle = was, idle })
	e := &made{how: Hearing{How: how, Voices: []Speaker{{"v1", "Yue", "premium"}, {"v2", "Tingting", ""}}}}
	b := phoneWith(t, demo.Normal, pageAssist, tag, Remote{}, func(m *Model) { m.Ear = e })
	return b, e
}

func (b *bench) hearing(e *made, text string) { e.told(Heard{Turn: e.turn, Text: text}); b.settle() }

// spoke is a sentence and the pause after it.
func (b *bench) spoke(e *made, text string) { b.hearing(e, text); b.settleFor(60 * time.Millisecond) }

func (b *bench) stage() string { return b.m.aloud.at.Peek() }

// A sentence goes out after a pause, its answer is read, and then it listens again.
func TestAloud(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	w := b.m.T.Assist
	b.click(w.Aloud.Start)
	b.has(w.Aloud.Hearing)
	aloudPause = time.Hour
	b.hearing(e, "谁在")
	b.has("谁在", w.Aloud.Pausing)
	if len(b.m.snap.Peek().Talk.Entries) != 0 {
		t.Fatal("sent before the end")
	}
	aloudPause = 30 * time.Millisecond
	b.spoke(e, "谁在等我")
	b.has(b.m.T.Waits.Many(4), w.Aloud.Reading)
	if len(e.read) != 1 || !strings.HasPrefix(e.read[0].Text, b.m.T.Waits.Many(4)) || e.asks {
		t.Fatalf("%+v", e.read)
	}
	if strings.Contains(e.read[0].Text, "周六徒步") {
		t.Error("read out what somebody else wrote")
	}
	e.told(Heard{Said: e.read[0].N})
	b.settle()
	if b.stage() != aloudHears {
		t.Fatal(b.stage())
	}
	b.click(w.Aloud.End)
	if e.on || b.stage() != "" {
		t.Error("goes on after the end")
	}
	e.told(Heard{Turn: e.turn, Text: "全部暂停"})
	b.settleFor(60 * time.Millisecond)
	if b.m.snap.Peek().Paused {
		t.Error("did something after the end")
	}
}

// Whoever speaks while an answer is read is heard at once. The phone does not
// take its own voice for theirs, and "stop" then only means the reading.
func TestInterrupt(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	b.click(b.m.T.Assist.Aloud.Start)
	b.spoke(e, "谁在等我")
	b.hearing(e, strings.TrimSuffix(b.m.T.Waits.Many(4), "。"))
	if e.hushed != 0 || b.stage() != aloudReads {
		t.Fatal("stopped at its own voice")
	}
	n := len(b.m.snap.Peek().Talk.Entries)
	b.spoke(e, "别说了")
	if e.hushed != 1 || b.stage() != aloudHears || len(b.m.snap.Peek().Talk.Entries) != n {
		t.Fatal(e.hushed, b.stage())
	}
	b.spoke(e, "谁在等我")
	b.spoke(e, b.m.T.Waits.Many(4)+"全部暂停")
	if !b.m.snap.Peek().Paused || b.lastSaid().Said != "全部暂停" {
		t.Errorf("%q", b.lastSaid().Said)
	}
}

// An answer that takes a while gets one word about it, which gives way to the answer and to the user.
func TestNod(t *testing.T) {
	was, again := aloudNod, aloudAgain
	aloudNod, aloudAgain = 40*time.Millisecond, 0
	t.Cleanup(func() { aloudNod, aloudAgain = was, again })
	b, e := talking(t, "zh-Hans", "phone")
	w := b.m.T.Assist.Aloud
	// asks has a sentence that the Mac is at.
	asks := func(id, state string) {
		s := b.m.snap.Peek()
		s.Talk = &desk.Assist{Aloud: true, Entries: append(slices.Clone(s.Talk.Entries), desk.Spoken{ID: id, Said: id, State: state, At: time.Now()})}
		b.m.snap.Set(s)
		b.m.awaits(id)
		b.settleFor(70 * time.Millisecond)
	}
	answers := func(id string) {
		s := b.m.snap.Peek()
		l := slices.Clone(s.Talk.Entries)
		i := slices.IndexFunc(l, func(x desk.Spoken) bool { return x.ID == id })
		l[i].State, l[i].Parts = "done", []desk.Outcome{{Kind: "already", Act: "pause"}}
		s.Talk = &desk.Assist{Aloud: true, Entries: l}
		b.m.snap.Set(s)
		b.settle()
	}
	b.click(w.Start)
	asks("a", "working")
	if len(e.read) != 1 || e.read[0].Text != w.Nods[0] || b.stage() != aloudNods {
		t.Fatalf("%+v %s", e.read, b.stage())
	}
	b.has(w.Waiting)
	b.settleFor(90 * time.Millisecond)
	if len(e.read) != 1 {
		t.Fatal("said it twice")
	}
	// The answer waits for the end of the word, and is read then.
	answers("a")
	if len(e.read) != 1 {
		t.Fatal("spoke over itself")
	}
	e.told(Heard{Said: e.read[0].N})
	b.settle()
	if len(e.read) != 2 || b.stage() != aloudReads {
		t.Fatalf("%+v", e.read)
	}
	e.told(Heard{Said: e.read[1].N})
	b.settle()
	// Another word the next time, and it stops as soon as the user talks.
	asks("b", "asked")
	if e.read[2].Text != w.Nods[1] {
		t.Error(e.read[2].Text)
	}
	aloudPause = time.Hour
	b.hearing(e, "接管了谁")
	if e.hushed != 1 || b.stage() != aloudHears {
		t.Fatal("went on over the user", e.hushed, b.stage())
	}
	// Not while the user speaks, not for what is answered, and not for what never got there.
	asks("c", "working")
	b.m.saying.Set("")
	asks("d", "done")
	n := len(e.read)
	for i, x := range e.read {
		if i > 2 && slices.Contains(w.Nods, x.Text) {
			t.Error("said while the user spoke, or after the answer", x.Text)
		}
	}
	e.told(Heard{Said: e.read[n-1].N})
	b.settle()
	b.m.awaits("nowhere")
	b.settleFor(70 * time.Millisecond)
	if len(e.read) != n {
		t.Error("looks at what is not there")
	}
	b.click(w.End)
	b.settleFor(70 * time.Millisecond)
}

// A name is easily heard wrong: whoever is answered from then on is tapped.
func TestSpokenCover(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	w := b.m.T.Assist
	b.click(w.Aloud.Start)
	b.spoke(e, "停止接管 林知夏")
	if b.state("c1") != desk.Held {
		t.Fatal("not stopped", b.state("c1"))
	}
	b.spoke(e, "恢复接管 林知夏")
	b.has("接管「林知夏」？")
	if b.state("c1") != desk.Held {
		t.Fatal("covered by voice")
	}
	b.click("接管")
	if b.state("c1") != desk.Covered {
		t.Fatal("not covered by a tap")
	}
	b.spoke(e, w.Ask[2])
	b.spoke(e, w.Ask[3])
	b.has(w.Aloud.Resume.Title(""))
	if !b.m.snap.Peek().Paused {
		t.Fatal("resumed by voice")
	}
	b.click(w.Aloud.Resume.Yes)
	if b.m.snap.Peek().Paused {
		t.Fatal("not resumed by a tap")
	}
}

// What needs a yes gets it on the screen only.
func TestNoSpokenYes(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	w := b.m.T.Assist
	b.click(w.Aloud.Start)
	b.spoke(e, "接管 苏木")
	b.has("接管「苏木」？")
	if x := e.read[len(e.read)-1].Text; !strings.Contains(x, w.Aloud.OnScreen) {
		t.Error(x)
	}
	e.told(Heard{Said: e.read[len(e.read)-1].N})
	b.settle()
	b.spoke(e, "确认")
	b.has(w.Aloud.Tap)
	if b.state("o1") != "" {
		t.Fatal("covered by a spoken yes")
	}
	b.click("接管")
	if b.state("o1") != desk.Covered {
		t.Error(b.state("o1"))
	}
}

// What was heard wrong can be corrected before it goes out.
func TestCorrect(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	w := b.m.T.Assist
	b.click(w.Aloud.Start)
	aloudPause = 200 * time.Millisecond
	b.hearing(e, "全部在听")
	b.click(w.Aloud.Change)
	b.settleFor(250 * time.Millisecond)
	if e.on || len(b.m.snap.Peek().Talk.Entries) != 0 {
		t.Fatal("sent while it is corrected")
	}
	b.has(w.Aloud.Fixing, "全部在听")
	b.m.saying.Set("全部暂停")
	b.settle()
	b.click(w.Send)
	if b.lastSaid().Said != "全部暂停" || !e.on || len(e.read) != 1 {
		t.Error(b.lastSaid().Said, e.on, e.read)
	}
}

// No sound goes to Apple before the user agreed, and none after they took it back.
func TestAppleOnlyWhenAgreed(t *testing.T) {
	b, e := talking(t, "zh-Hans", "apple")
	w, kept := b.m.T.Assist.Aloud, false
	b.m.KeepAloud = func(_ string, apple bool) { kept = apple }
	b.click(w.Start)
	b.has(w.AppleTitle)
	if e.on {
		t.Fatal("listens already")
	}
	b.click(b.m.T.Cancel)
	if e.on || kept || b.stage() != "" {
		t.Fatal("took a no for a yes")
	}
	b.m.saying.Set("half a sentence")
	b.click(w.Start)
	b.click(b.m.T.Cancel)
	if b.m.saying.Peek() != "half a sentence" {
		t.Error("lost what was written")
	}
	b.m.saying.Set("")
	b.click(w.Start)
	b.click(w.AppleYes)
	if !e.on || !e.asks || !kept {
		t.Fatal(e.on, e.asks, kept)
	}
	b.click(w.End)
	b.click("设置")
	b.click(b.m.T.Shelves.Names["general"])
	b.has(w.HowIs["apple"])
	b.click(w.How)
	if kept {
		t.Error("not taken back")
	}
	b.click("助手")
	b.click(w.Start)
	b.has(w.AppleTitle)
}

func TestFetchLanguage(t *testing.T) {
	b, e := talking(t, "zh-Hans", "fetch")
	w := b.m.T.Assist.Aloud
	e.fetch = errors.New("offline")
	b.click(w.Start)
	b.has(w.FetchTitle)
	b.click(w.FetchYes)
	b.has(w.Over["load"])
	e.fetch = nil
	b.click(w.Start)
	b.click(w.FetchYes)
	if !e.on || e.fetched != 2 || e.asks {
		t.Error(e.on, e.fetched, e.asks)
	}
}

// Whatever ends it is said, and nothing goes on listening behind that.
func TestAloudOver(t *testing.T) {
	for _, why := range []string{"denied", "speech", "call", "headset", "net", "away", "failed"} {
		b, e := talking(t, "zh-Hans", "phone")
		w := b.m.T.Assist.Aloud
		b.click(w.Start)
		e.told(Heard{Over: why})
		b.settle()
		b.has(w.Over[why])
		if e.on || b.stage() != "" || (len(e.last) > 0) != (why == "net") {
			t.Error(why, e.on, b.stage(), e.last)
		}
		phoneOff()
	}
	b, e := talking(t, "zh-Hans", "none")
	w := b.m.T.Assist.Aloud
	b.click(w.Start)
	b.has(w.Over["none"])
	e.how.How = "phone"
	b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{} })
	b.click(w.Start)
	b.has(w.Over["old"])
	b.alter(func(s *desk.Snapshot) { s.Talk = &desk.Assist{Aloud: true} })
	b.click(w.Start)
	b.d.Show(demo.Failed)
	b.settle()
	if e.on || !slices.Contains(e.last, w.Over["far"]) {
		t.Error("the Mac is gone", e.on, e.last)
	}
}

func TestAloudQuiet(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	aloudIdle = 80 * time.Millisecond
	b.click(b.m.T.Assist.Aloud.Start)
	b.settleFor(150 * time.Millisecond)
	b.has(b.m.T.Assist.Aloud.Over["quiet"])
	if e.on {
		t.Error("still listens")
	}
}

// Another page is not where one talks.
func TestAloudLeaves(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	b.click(b.m.T.Assist.Aloud.Start)
	b.click("对话")
	if e.on || b.stage() != "" {
		t.Error("listens on another page")
	}
}

// What did not get to the Mac is said, since nobody may be looking.
func TestAloudUnsent(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	b.m.svc = &deaf{Service: b.d, off: true}
	b.click(b.m.T.Assist.Aloud.Start)
	b.spoke(e, "全部暂停")
	b.has(b.m.T.Assist.Unsent)
	if len(e.read) != 1 || e.read[0].Text != b.m.T.Assist.Unsent {
		t.Errorf("%+v", e.read)
	}
}

// Only an iPhone has a microphone here.
func TestNoEar(t *testing.T) {
	b := phone(t, demo.Normal, pageAssist, "zh-Hans", Remote{})
	if b.tt.HasText(b.m.T.Assist.Aloud.Start) {
		t.Error("a microphone without an ear")
	}
	b.click("设置")
	b.click(b.m.T.Shelves.Names["general"])
	if b.tt.HasText(b.m.T.Assist.Aloud.Section) {
		t.Error("settings of nothing")
	}
}

func TestVoices(t *testing.T) {
	b, e := talking(t, "zh-Hans", "phone")
	w, kept := b.m.T.Assist.Aloud, ""
	b.m.KeepAloud = func(voice string, _ bool) { kept = voice }
	b.click("设置")
	b.click(b.m.T.Shelves.Names["general"])
	b.click(w.Voice)
	b.click("Tingting")
	b.click(w.Try)
	if kept != "v2" || len(e.last) != 1 || e.last[0] != w.Sample {
		t.Error(kept, e.last)
	}
}

// Every kind of answer has something to read, in every language.
func TestOutLoud(t *testing.T) {
	for _, tag := range words.Tags {
		b, _ := talking(t, tag, "phone")
		if u := b.tt.Untracked(); len(u) > 0 {
			t.Errorf("read once and never again: %v", u)
		}
		for _, e := range slices.Concat(assistEntries(b), staged(b)) {
			for _, p := range e.Parts {
				text := b.m.outLoud(desk.Spoken{State: "done", Parts: []desk.Outcome{p}})
				if text == "" || p.Kind != "something new" && strings.Contains(text, b.m.T.Assist.Newer) {
					t.Errorf("%s: %+v: %q", tag, p, text)
				}
			}
		}
		for _, k := range desk.Cards {
			if k == "ask" || k == "date" || k == "did" || k == "already" || k == "missing" || k == "day" || k == "state" || k == "person" || k == "help" || k == "work" || k == "app" {
				continue // needs more than its kind
			}
			if text := b.m.outLoud(desk.Spoken{State: "done", Parts: []desk.Outcome{{Kind: k}}}); strings.Contains(text, b.m.T.Assist.Newer) {
				t.Errorf("%s: %s is not known", tag, k)
			}
		}
		phoneOff()
	}
}

// Its settings are under General, and the search finds them.
func TestAloudSettings(t *testing.T) {
	b, _ := talking(t, "zh-Hans", "phone")
	defer phoneOff()
	b.m.Go(pageSettings)
	b.settle()
	b.click(b.m.T.Shelves.Names["general"])
	b.has(b.m.T.Assist.Aloud.Section, b.m.T.Assist.Aloud.Voice)
	found := false
	for _, k := range b.m.knobs(b.m.T) {
		found = found || k.id == "aloud"
	}
	if !found {
		t.Error("the search does not know it")
	}
}

func TestAloudShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range words.Tags {
		for _, dark := range []bool{false, true} {
			b, e := talking(t, tag, "phone")
			b.tt.SetDark(dark)
			w := b.m.T.Assist
			shot := func(name string) {
				shoot(t, dir+"/aloud-"+name+"-"+tag+map[bool]string{true: "-dark"}[dark]+".png", b.tt.Image())
			}
			shot("off")
			b.click(w.Aloud.Start)
			b.spoke(e, w.Ask[0])
			shot("reads")
			e.told(Heard{Said: e.read[0].N})
			b.settle()
			aloudPause = time.Hour
			b.hearing(e, w.AskHold(b.m.chatOf("c1").Name))
			shot("hears")
			b.click(w.Aloud.Change)
			shot("fixes")
			b.click(w.Aloud.End)
			e.how.How = "apple"
			b.click(w.Aloud.Start)
			shot("apple")
			b.click(b.m.T.Cancel)
			e.how.How = "fetch"
			b.click(w.Aloud.Start)
			shot("fetch")
			b.click(b.m.T.Cancel)
			e.how.How = "phone"
			b.click(w.Aloud.Start)
			e.told(Heard{Over: "denied"})
			b.settle()
			shot("denied")
			b.m.Go(pageSettings)
			b.m.enter(setGeneral)
			b.settle()
			shot("settings")
			if tag != "zh-Hans" {
				if f := b.foreign(tag); len(f) > 0 {
					t.Errorf("in Chinese: %q", f)
				}
			}
			phoneOff()
		}
	}
}
