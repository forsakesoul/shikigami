package view

import (
	"image/png"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// The Overview has one line, which leads to the list. What needs no answer is
// folded there.
func TestWaiting(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Waits
	b.has(w.Many(4))
	if b.tt.HasText("周六徒步还去不去，我好订车") {
		t.Error("the messages are on the Overview too")
	}
	b.click(w.See)
	b.has("周六徒步还去不去，我好订车", "[图片]", w.Idle(1))
	if b.tt.HasText("谢谢，收到了") || b.tt.HasText(b.m.T.Covered) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.click(w.Skip + " " + b.m.snap.Peek().Waiting[0].Name)
	b.has(w.Idle(2))
	b.click(w.Idle(2))
	b.has("谢谢，收到了")
	if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, w.Why["dropped"]) || !strings.Contains(s, w.Why["thanks"]) {
		t.Errorf("%q", s)
	}
	b.alter(func(s *desk.Snapshot) { s.Waiting = []desk.Wait{} })
	b.has(w.None)
	b.click("总览")
	if b.tt.HasText(w.See) {
		t.Error("a line about nobody")
	}
}

// The AI writes, the user changes it and sends it, and can take it back.
func TestAnswerAWait(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.m.chatTab.Set(0)
	b.settle()
	w := b.m.T.Waits
	of := func(id string) desk.Wait {
		l := b.m.snap.Peek().Waiting
		return l[slices.IndexFunc(l, func(x desk.Wait) bool { return x.ID == id })]
	}
	who := of("o2")
	b.click(w.Write + " " + who.Name)
	draft := of("o2").Answer
	if draft == nil || draft.Text == "" {
		t.Fatalf("%+v", draft)
	}
	b.m.answer(draft.ID).Set("changed by hand")
	b.settle()
	b.click(w.Send + " " + who.Name)
	b.has("changed by hand", w.Soon)
	b.click(w.Undo + " " + who.Name)
	if a := of("o2").Answer; a.State != "draft" || b.m.answer(a.ID).Peek() != "changed by hand" {
		t.Errorf("%+v", a)
	}
	// Nothing is made up where the AI cannot know.
	b.click(w.Write + " " + of("o8").Name)
	b.has(w.NoDraft(of("o8").Answer.Why))
	if b.tt.Click(w.Send+" "+of("o8").Name) == nil && of("o8").Answer.State != "draft" {
		t.Error("sent nothing at all")
	}
	b.alter(func(s *desk.Snapshot) {
		s.Waiting = slices.Clone(s.Waiting)
		s.Waiting[0].Answer = &desk.Answer{ID: "x", State: "draft", Text: "a", Trouble: "changed"}
	})
	b.has(w.Trouble["changed"])
	// Where the AI is kept out, it is not offered.
	b.alter(func(s *desk.Snapshot) {
		s.Waiting = slices.Clone(s.Waiting)
		s.Waiting[0].Answer, s.Waiting[0].Shut = nil, true
	})
	b.has(b.m.snap.Peek().Waiting[0].Name)
	if b.tt.Click(w.Write+" "+b.m.snap.Peek().Waiting[0].Name) == nil {
		t.Error("offered in a chat that is shut")
	}
}

// Below a message stands which session got it. The Mac can show that one, the
// phone only says it.
func TestGivenTo(t *testing.T) {
	check := func(b *bench) {
		b.m.chatTab.Set(0)
		b.click(b.m.T.Chats)
		w, g := b.m.T.Waits, *b.m.snap.Peek().Waiting[0].Given
		text := func() string { return strings.Join(b.tt.Texts(), "\n") }
		if x := text(); !strings.Contains(x, "交给了「"+g.Name+"」"+w.Now["working"]) || !strings.Contains(x, w.Now["closed"]) {
			t.Errorf("%q", x)
		}
		b.alter(func(s *desk.Snapshot) {
			s.Waiting = slices.Clone(s.Waiting)
			s.Waiting[0].Given = &desk.Given{At: g.At, State: "unsure", Session: g.Session}
			s.Waiting[1].Given = nil
		})
		if x := text(); !strings.Contains(x, "交给了一个会话"+w.Now["unsure"]) || strings.Contains(x, w.Now["closed"]) {
			t.Errorf("%q", x)
		}
	}
	mac := open(t, demo.Normal, pageHome)
	check(mac)
	mac.click(mac.m.T.OpenSession)
	far := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
	check(far)
	if far.tt.Click(far.m.T.OpenSession) == nil {
		t.Error("a phone cannot show a session")
	}
}

// An older service does not know who waits.
func TestNoWaits(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.m.chatTab.Set(0)
	b.alter(func(s *desk.Snapshot) { s.Waiting = nil })
	b.has(b.m.T.Covered)
	if b.tt.HasText(b.m.T.Waits.Tab) {
		t.Error("offered")
	}
}

type memoryWaits struct {
	list []desk.Wait
	at   time.Time
}

func (k *memoryWaits) Load() ([]desk.Wait, time.Time)      { return k.list, k.at }
func (k *memoryWaits) Save(list []desk.Wait, at time.Time) { k.list, k.at = list, at }
func (k *memoryWaits) Clear()                              { *k = memoryWaits{} }

// Without the Mac the phone shows who waited, with nothing to press.
func TestWaitingWithoutTheMac(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{Forget: func() error { return nil }, Changed: func() {}})
	kept, w := &memoryWaits{}, b.m.T.Waits
	b.m.KeptWaits = kept
	b.d.Ask() // something changed
	b.settle()
	if len(kept.list) != 5 {
		t.Fatalf("kept %d", len(kept.list))
	}
	b.d.Show(demo.Failed)
	b.settle()
	b.click("对话")
	b.has("周六徒步还去不去，我好订车", w.Old(b.m.T.Ago(0)))
	if b.tt.Click(w.Skip+" "+kept.list[0].Name) == nil {
		t.Error("something to press")
	}
	b.m.unpair()
	if !kept.at.IsZero() {
		t.Error("kept after unpairing")
	}
}

func TestWaitingShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	save := func(b *bench, name string) {
		b.settle()
		f, err := os.Create(dir + "/" + name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
	for _, page := range []string{pageHome, pageChats} {
		for _, dark := range []bool{false, true} {
			b := open(t, demo.Normal, page)
			b.m.chatTab.Set(0)
			b.tt = ui.NewTester(b.m.Main, 1080, 760)
			b.tt.SetDark(dark)
			save(b, "waiting-"+page+map[bool]string{true: "-dark"}[dark])
		}
	}
	for name, wide := range map[string]bool{"answer": true, "answer-phone": false} {
		var b *bench
		if wide {
			b = open(t, demo.Normal, pageChats)
			b.m.chatTab.Set(0)
			b.tt = ui.NewTester(b.m.Main, 1080, 760)
		} else {
			b = phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
			b.tt = ui.NewTester(func() { b.m.Phone(Remote{}) }, 390, 1300) // all of it at once
			b.settle()
			b.click(b.m.T.Chats)
		}
		b.settle()
		w := b.m.T.Waits
		for _, x := range b.m.snap.Peek().Waiting {
			if x.ID == "o2" || x.ID == "c3" || x.ID == "o8" {
				b.click(w.Write + " " + x.Name)
				if x.ID == "c3" {
					b.click(w.Send + " " + x.Name)
				}
			}
		}
		save(b, "waiting-"+name)
	}
	for _, tag := range []string{"zh-Hans", "en", "es", "ja"} {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageHome, tag, Remote{})
			b.click(b.m.T.Chats)
			save(b, "waiting-phone-"+tag)
		})
	}
}
