package view

import (
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// tune opens the panel of a chat from its menu.
func (b *bench) tune(id string) {
	b.Helper()
	if onPhone {
		b.rest(id, b.m.T.Tune.Item)
		return
	}
	b.click(b.m.T.More + " " + b.m.chatOf(id).Name)
	if err := b.tt.ChooseMenuItem(b.m.T.Tune.Item); err != nil {
		b.Fatal(err)
	}
	b.settle()
	b.tt.Advance(time.Second)
}

// with changes a chat as the service would.
func (b *bench) with(id string, fn func(c *desk.Chat)) {
	x := b.m.snap.Peek()
	x.Chats = slices.Clone(x.Chats)
	for i := range x.Chats {
		if x.Chats[i].ID == id {
			fn(&x.Chats[i])
		}
	}
	b.m.snap.Set(x)
	b.settle()
}

// The Mac and the phone show the same panel, and both change the chat at once.
func TestTune(t *testing.T) {
	for _, small := range []bool{false, true} { // the phone last: its sizes stay until the test ends
		b := (*bench)(nil)
		if small {
			b = phone(t, demo.Normal, pageChats, "zh-Hans", Remote{})
			b.m.chatTab.Set(1)
			b.settle()
		} else {
			b = open(t, demo.Normal, pageChats)
		}
		w := b.m.T
		b.tune("c1")
		b.has(w.Tune.Title(b.m.chatOf("c1").Name), w.Net.MarkTitle, w.Tune.CarefulSub, w.Tune.NormalSub(10), w.Tune.Always)
		if b.tt.HasExactText(w.Tune.Casual) || b.tt.HasText(w.Tune.Most) { // small talk is for groups
			t.Errorf("%q", b.tt.Texts())
		}
		b.click(w.Tune.Fine)
		b.has(w.Tune.Most, w.Tune.Counts)
		if b.tt.HasExactText(w.Tune.None) || b.tt.HasText(w.Tune.Risk) {
			t.Errorf("%q", b.tt.Texts())
		}
		b.click(w.Net.MarkOn)
		b.click("30")
		if c := b.m.chatOf("c1"); c.Mark != "on" || c.Limit.Most != 30 {
			t.Fatalf("%+v %+v", c, c.Limit)
		}
		b.has(w.Tune.NormalSub(30))
		// A level comes with its own number.
		b.click(w.Tune.Careful)
		if c := b.m.chatOf("c1"); c.Level != desk.Careful || !c.Review || c.Limit.Most != 10 {
			t.Fatalf("%+v %+v", c, c.Limit)
		}
		b.click(w.Net.MarkFollow)
		if c := b.m.chatOf("c1"); c.Mark != "" {
			t.Fatalf("%+v", c)
		}
		until := b.m.now.Peek().Add(20 * time.Minute)
		b.with("c1", func(c *desk.Chat) { c.Limit = &desk.Limit{Most: 25, Until: until} })
		b.has("25", w.Tune.Full(until))
		b.click(w.Net.Close)
		if b.m.tuning.Peek() != nil {
			t.Error("still open")
		}
	}
}

// A group that a session follows has no limit unless the user sets one.
func TestTuneFollowed(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.tune("c3")
	b.has(b.m.T.Tune.NormalSub(0)) // no limit to speak of
	if b.tt.HasExactText(b.m.T.Tune.Casual) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.click(b.m.T.Tune.Fine)
	b.has(b.m.T.Tune.None)
	b.click("20")
	if l := b.m.chatOf("c3").Limit; l.Most != 20 {
		t.Fatalf("%+v", l)
	}
	b.click(b.m.T.Tune.None)
	if l := b.m.chatOf("c3").Limit; l.Most != 0 {
		t.Fatalf("%+v", l)
	}
}

// Where nobody counts there is no number, and an older shikigami has neither.
func TestTuneLess(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.with("c1", func(c *desk.Chat) { c.Limit = nil })
	b.tune("c1")
	if b.tt.HasText(b.m.T.Tune.Most) {
		t.Errorf("%q", b.tt.Texts())
	}
	if b.tt.HasText(b.m.T.Tune.Fine) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.click(b.m.T.Net.Close)
	x := b.m.snap.Peek()
	x.Marks = nil
	b.m.snap.Set(x)
	b.with("c1", func(c *desk.Chat) { c.Level, c.Levels = "", nil })
	b.click(b.m.T.More + " " + b.m.chatOf("c1").Name)
	if slices.Contains(b.tt.Menu(), b.m.T.Tune.Item) {
		t.Errorf("%q", b.tt.Menu())
	}
}

// In a group that on-call answers there is small talk to choose, and the list
// shows what was chosen. An older shikigami keeps its item in the menu.
func TestTuneCasual(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	w := b.m.T
	b.tune("c11")
	b.has(w.Tune.CasualSub(20))
	b.click(w.Tune.Casual)
	if c := b.m.chatOf("c11"); c.Level != desk.Casual || c.Limit.Most != 20 {
		t.Fatalf("%+v %+v", c, c.Limit)
	}
	b.has(w.Tune.Risk) // WeChat, and more than ten
	b.click(w.Net.Close)
	b.has(w.Tune.Casual)
	menu := func() []string {
		b.click(w.More + " " + b.m.chatOf("c2").Name)
		return b.tt.Menu()
	}
	if m := menu(); slices.Contains(m, w.Review) {
		t.Errorf("%q", m)
	}
	b.with("c2", func(c *desk.Chat) { c.Level, c.Levels = "", nil })
	if m := menu(); !slices.Contains(m, w.Review) {
		t.Errorf("%q", m)
	}
}

// What the app says of the risk is what the service says.
func TestTuneRisk(t *testing.T) {
	src, err := os.ReadFile("../../src/platforms/lark/wechat-limit.ts")
	if err != nil {
		t.Fatal(err)
	}
	for _, tag := range words.Tags {
		if r := words.For(tag).Tune.Risk; r == "" || !strings.Contains(string(src), r) {
			t.Errorf("%s: %q", tag, r)
		}
	}
	b := open(t, demo.Normal, pageChats)
	b.tune("c6")
	b.click(b.m.T.Tune.Fine)
	b.has(b.m.T.Tune.Risk)
}

func TestTuneShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, small := range []bool{false, true} {
		for _, tag := range words.Tags {
			for _, id := range []string{"c1", "c11"} {
				b, name := (*bench)(nil), "mac"
				if small {
					b, name = phone(t, demo.Normal, pageChats, tag, Remote{}), "phone"
					b.m.chatTab.Set(3) // the groups, or else the last one is below the edge
					if id == "c1" {
						b.m.chatTab.Set(1)
					}
					b.settle()
				} else {
					b = open(t, demo.Normal, pageChats)
					b.speak(tag)
					b.tt.Resize(1080, 800)
					b.tt.SetDark(id == "c1")
				}
				b.settle()
				b.tune(id)
				if id == "c11" {
					b.click(b.m.T.Tune.Casual)
					b.click(b.m.T.Tune.Fine)
				}
				b.tt.Advance(time.Second)
				shoot(t, dir+"/tune-"+tag+"-"+name+"-"+id+".png", b.tt.Image())
			}
		}
	}
}
