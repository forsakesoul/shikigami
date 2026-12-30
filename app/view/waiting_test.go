package view

import (
	"image/png"
	"os"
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
	for _, tag := range []string{"zh-Hans", "en", "es", "ja"} {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageHome, tag, Remote{})
			b.click(b.m.T.Chats)
			save(b, "waiting-phone-"+tag)
		})
	}
}
