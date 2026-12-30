package view

import (
	"encoding/json"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) onCall(want ...bool) {
	b.Helper()
	var got []bool
	for _, m := range ui.Untrack(b.m.models) {
		got = append(got, len(ui.Untrack(m.dutyOf)) > 0)
	}
	if !slices.Equal(got, want) {
		b.Errorf("on call: %v, want %v", got, want)
	}
}

func TestTakeOver(t *testing.T) {
	b, x := several(t, demo.Empty, "zh-Hans", demo.Normal)
	x.there["a"].Groups, b.d.Missing = []string{"发版群"}, []string{"旧群"}
	x.there["a"].Leave(nil) // shows the groups
	b.settle()
	b.has("「Studio」正在值班，这台没有回复消息")
	b.click("换成这台值班…")
	b.has("让「Laptop」值班？", "会话自己跟的群会跟着停：发版群。那台重新值班后恢复。")
	b.click("取消")
	b.onCall(false, true)
	b.click("换成这台值班…")
	b.click("换过来")
	b.settle()
	b.onCall(true, false)
	b.has("现在是「Laptop」在值班", "这些对话在那台上打不开，没有接管：旧群")
	// And back, from the window of the other one.
	b.m.see("a")
	b.settle()
	b.click("换成这台值班…")
	b.click("换过来")
	b.settle()
	b.onCall(false, true)
}

func TestKeepOne(t *testing.T) {
	for i, name := range []string{"Laptop", "Studio"} {
		b, _ := several(t, demo.Normal, "zh-Hans", demo.Normal)
		b.click("只留「" + name + "」")
		b.click("换过来")
		b.settle()
		b.onCall(i == 0, i == 1)
	}
}

// Neither a Mac whose shikigami does not know how nor one that cannot answer is
// offered.
func TestCannotTakeOver(t *testing.T) {
	b, x := several(t, demo.Empty, "zh-Hans", demo.Normal)
	x.there["a"].Mac = ""
	x.there["a"].Leave(nil)
	b.settle()
	b.has("「Studio」要更新式神才能换值班")
	if err := b.tt.Click("换成这台值班…"); err == nil {
		t.Error("offered")
	}
}

// Cut off, it says that nobody answers, and goes on by itself once both are
// there.
func TestHalfway(t *testing.T) {
	b, x := several(t, demo.Empty, "zh-Hans", demo.Normal)
	lost := errors.New("lost")
	b.d.OnStep = func(s desk.ShiftStep) error { return lost }
	b.click("换成这台值班…")
	b.click("换过来")
	b.settle()
	b.onCall(false, false)
	if !b.m.unsettled() {
		t.Error("the connection would be let go")
	}
	late := func() { // half a minute passes
		b.m.now.Set(time.Now().Add(time.Minute))
		b.m.shifted, b.m.since = time.Time{}, time.Now().Add(-time.Minute)
		x.there["a"].Leave(nil)
		b.settle()
	}
	b.m.now.Set(time.Now().Add(time.Minute))
	b.settle()
	b.has("换值班没做完，两台现在都没有回复")
	late()
	b.d.OnStep = nil
	late()
	late()
	b.onCall(true, false)
	if b.tt.HasText("换值班没做完，两台现在都没有回复") || b.m.unsettled() {
		t.Error("still halfway")
	}
}

// The Mac that it was on its way to is on call by other means: somebody answers,
// so nobody says otherwise.
func TestHalfwayButOn(t *testing.T) {
	b, x := several(t, demo.Normal, "zh-Hans", demo.Normal)
	b.m.shifted = time.Now()
	if _, err := x.there["a"].Shift(t.Context(), desk.ShiftStep{Do: "give", App: desk.Lark, Who: "me", ID: "s", To: &desk.Mac{ID: "mac-here", Name: "Laptop"}}); err != nil {
		t.Fatal(err)
	}
	b.m.now.Set(time.Now().Add(time.Minute))
	b.settle()
	b.onCall(true, false)
	if b.tt.HasText("换值班没做完，两台现在都没有回复") {
		t.Error("says that nobody answers")
	}
	b.m.shifted = time.Time{}
	b.m.cutOff = "s"
	b.m.since = time.Now().Add(-time.Minute)
	b.m.endShift()
	b.settle()
	if !slices.Contains(b.m.snap.Peek().Duty[0].Took, "s") {
		t.Fatal("the other Mac stopped without handing over its chats")
	}
}

// One that cannot be reached may still answer. The user can have this one all
// the same, and the other stops once it is there again.
func TestAlone(t *testing.T) {
	b, x := several(t, demo.Empty, "zh-Hans", demo.Failed)
	b.click("仍让这台值班…")
	b.has("连不上「Studio」，不知道它是不是还在回复，对方可能收到两条。等它连上，会自动让它停下。")
	b.has("会接管：Lin、Release。")
	b.click("让这台值班")
	b.settle()
	b.onCall(true, false)
	if b.m.snap.Peek().All || len(b.m.snap.Peek().Chats) != 2 {
		t.Errorf("more than the other one had: %+v", b.m.snap.Peek().Chats)
	}
	if !slices.Equal(x.list[0].Stop, []string{"lark me"}) {
		t.Fatalf("%+v", x.list[0])
	}
	b.m.shifted = time.Time{}
	x.there["a"].Show(demo.Normal)
	b.settle()
	b.settle()
	b.onCall(true, false)
	b.m.shifted = time.Time{}
	x.there["a"].Leave(nil)
	b.settle()
	if len(x.list[0].Stop) != 0 {
		t.Errorf("%+v", x.list[0])
	}
}

// What the other one looked after is not known: this one does not guess, the
// user chooses.
func TestAloneUnknown(t *testing.T) {
	for name, on := range map[string]string{"an old shikigami there": "null", "nothing": `{"All":false}`, "all": `{"All":true}`, "all but one": `{"All":true,"Off":[{"Chat":"x","Name":"Ann"}]}`} {
		b, x := several(t, demo.Empty, "zh-Hans", demo.Failed)
		x.list[0].On = map[string]json.RawMessage{"lark me": json.RawMessage(on)}
		b.m.MacsChanged()
		b.settle()
		if !strings.Contains(on, "true") {
			if err := b.tt.Click("仍让这台值班…"); err == nil {
				t.Errorf("%s: offered", name)
			}
			b.click("去选对话")
			if b.m.page.Peek() != pageChats {
				t.Errorf("%s: at %v", name, b.m.page.Peek())
			}
			b.onCall(false, false)
			continue
		}
		b.click("仍让这台值班…")
		b.has(map[string]string{"all": "会接管全部对话。", "all but one": "会接管全部对话，这些除外：Ann。"}[name])
	}
}

// What is noted of another Mac comes from what it said last.
func TestScopeNoted(t *testing.T) {
	_, x := several(t, demo.Empty, "zh-Hans", demo.Normal)
	x.mu.Lock()
	defer x.mu.Unlock()
	if r, ok := (desk.Shift{Scope: x.list[0].On["lark me"]}).Reach(); !ok || !r.All && len(r.Targets) == 2 && r.Targets[0].Name == "Lin" {
		t.Errorf("%+v", r)
	}
}

func TestShiftInEveryLanguage(t *testing.T) {
	dir := os.Getenv("SHIKIGAMI_MACS_SHOTS")
	for _, tag := range words.Tags {
		look := func(b *bench, name string) {
			t.Helper()
			if u := b.tt.Untracked(); len(u) > 0 {
				t.Errorf("%s %s: read once and never again: %v", tag, name, u)
			}
			if tag != "zh-Hans" {
				if f := b.foreign(tag); len(f) > 0 {
					t.Errorf("%s %s: in Chinese: %q", tag, name, f)
				}
			}
			if dir != "" {
				shoot(t, dir+"/shift-"+tag+"-"+name+".png", b.tt.Image())
			}
		}
		b, x := several(t, demo.Empty, tag, demo.Normal)
		x.there["a"].Groups = []string{"Release"}
		x.there["a"].Leave(nil)
		b.settle()
		look(b, "standby")
		b.click(b.m.T.Macs.Here)
		look(b, "ask")
		b.d.OnStep = func(desk.ShiftStep) error { return errors.New("lost") }
		b.click(b.m.T.Macs.ChangeYes)
		b.m.now.Set(time.Now().Add(time.Minute))
		b.settle()
		b.has(b.m.T.Macs.Half)
		look(b, "half")
		b, _ = several(t, demo.Empty, tag, demo.Failed)
		b.click(b.m.T.Macs.Alone)
		look(b, "alone")
		b, _ = several(t, demo.Normal, tag, demo.Normal)
		look(b, "twice")
	}
}
