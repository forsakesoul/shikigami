package view

import (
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
	x.Marks, x.Usual = nil, nil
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

// Saying little is there for groups alone. Where an AI says a lot the list has a
// hint that leads there, and it goes once that is chosen.
func TestTuneSparing(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	w := b.m.T.Tune
	b.has(w.Share(45, 112), w.Much)
	b.click(w.Change + " " + b.m.chatOf("c11").Name)
	b.has(w.SparingSub(10))
	b.click(w.Sparing)
	if c := b.m.chatOf("c11"); c.Manner() != desk.Sparing || c.Level != desk.Normal || c.Limit.Most != 10 {
		t.Fatalf("%+v %+v", c, c.Limit)
	}
	b.click(b.m.T.Net.Close)
	b.has(w.Sparing, w.Share(45, 112))
	if b.tt.HasText(w.Much) {
		t.Error("the hint stays")
	}
	b.tune("c11")
	b.click(w.Casual)
	if c := b.m.chatOf("c11"); c.Manner() != desk.Casual || *c.Sparing {
		t.Fatalf("%+v", c)
	}
	b.click(b.m.T.Net.Close)
	b.tune("c1")
	if b.tt.HasExactText(w.Sparing) {
		t.Error("offered for one person")
	}
	// An older shikigami knows nothing of it.
	b.click(b.m.T.Net.Close)
	b.with("c11", func(c *desk.Chat) { c.Sparing, c.Share = nil, nil })
	b.tune("c11")
	if b.tt.HasExactText(w.Sparing) || b.tt.HasText(w.Much) {
		t.Error("offered by an old shikigami")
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
				if id == "c11" { // the hint in the list
					shoot(t, dir+"/said-"+tag+"-"+name+".png", b.tt.Image())
				}
				b.tune(id)
				if id == "c11" {
					b.click(b.m.T.Tune.Sparing)
					b.click(b.m.T.Tune.Fine)
				}
				b.tt.Advance(time.Second)
				shoot(t, dir+"/tune-"+tag+"-"+name+"-"+id+".png", b.tt.Image())
			}
		}
	}
}

// How the user writes in one chat: seen, written, taken back, and none of it
// where messages carry the AI mark.
func TestSpeak(t *testing.T) {
	for _, small := range []bool{false, true} {
		b := (*bench)(nil)
		if small {
			b = phone(t, demo.Normal, pageChats, "zh-Hans", Remote{})
			b.m.chatTab.Set(1)
			b.settle()
		} else {
			b = open(t, demo.Normal, pageChats)
		}
		w, usual := b.m.T.Tune.Speak, *b.m.snap.Peek().Usual
		b.tune("c7")
		b.has(w.Item, w.SubUsual)
		b.click(w.Item)
		b.has(w.Gets, w.Usual, usual, w.Wants[1], w.None)
		if b.tt.HasExactText(b.m.T.Tune.Always) || b.tt.HasText(w.Before) || b.tt.HasText(w.Back) {
			t.Errorf("%q", b.tt.Texts())
		}
		b.click(w.Write) // begins with the usual one
		b.click(w.Save)
		if v := b.m.chatOf("c7").Voice; v == nil || v.Text != usual {
			t.Fatalf("%+v", v)
		}
		b.with("c7", func(c *desk.Chat) { c.Voice = &desk.ChatVoice{Text: "很短", Before: "更短"} })
		b.has(w.This[1], "很短")
		if b.tt.HasText(usual) {
			t.Error("the usual way is still there")
		}
		b.click(w.Before)
		if v := b.m.chatOf("c7").Voice; v.Text != "更短" || v.Before != usual {
			t.Fatalf("%+v", v)
		}
		b.click(w.Back)
		if v := b.m.chatOf("c7").Voice; v.Text != "" || v.Before != "更短" {
			t.Fatalf("%+v", v)
		}
		b.has(w.Usual, usual, w.Before)
		b.with("c7", func(c *desk.Chat) { c.Marked = true })
		b.has(w.Marked, w.Wants[1])
		if b.tt.HasText(w.Write) || b.tt.HasText(usual) {
			t.Errorf("%q", b.tt.Texts())
		}
		b.click(w.Return)
		b.has(b.m.T.Tune.Always, w.SubMarked)
	}
}

// Learning it from the chat: shown before it is kept, and left without a trace.
func TestSpeakLearn(t *testing.T) {
	for _, small := range []bool{false, true} {
		b := (*bench)(nil)
		if small {
			b = phone(t, demo.Normal, pageChats, "zh-Hans", Remote{})
			b.m.chatTab.Set(1)
			b.settle()
		} else {
			b = open(t, demo.Normal, pageChats)
		}
		w := b.m.T.Tune.Speak
		l := w.Learn
		b.tune("c7")
		b.click(w.Item)
		b.has(l.Asks)
		b.click(l.Item)
		got := b.m.chatOf("c7").Learn
		b.has(l.Title, l.Unsent, l.Now, l.Then, l.Was, got.Tries[0].Now, got.Tries[2].Was, got.Examples[0])
		b.click(l.Leave)
		if c := b.m.chatOf("c7"); c.Learn != nil || c.Voice != nil {
			t.Fatalf("%+v", c)
		}
		b.click(l.Item)
		if small {
			b.tt.Scroll(ui.Point{X: 195, Y: 500}, 0, 3000)
			b.settle()
		}
		b.click(l.Drop(got.Examples[0]))
		if b.tt.HasText(got.Examples[0]) {
			t.Error("the example is still there")
		}
		b.click(l.Use)
		v := b.m.chatOf("c7").Voice
		if v == nil || strings.Contains(v.Text, got.Examples[0]) || !strings.Contains(v.Text, got.Examples[1]) {
			t.Fatalf("%+v", v)
		}
		b.has(w.This[1], v.Text, l.Again)
		b.with("c7", func(c *desk.Chat) { c.Voice = &desk.ChatVoice{Text: "很短", Hidden: 5} })
		b.has("很短", l.Hidden(5))
		if b.tt.HasText(w.Edit + " " + w.This[1]) {
			t.Error("it can be written anew without the examples")
		}
		b.with("c7", func(c *desk.Chat) { c.Learn = &desk.VoiceStudy{State: "writing"} })
		b.has(l.Writing, l.Stop)
		b.with("c7", func(c *desk.Chat) { c.Learn = &desk.VoiceStudy{State: "failed"} })
		b.has(l.Failed, l.Retry)
		b.with("c7", func(c *desk.Chat) { c.Learn = &desk.VoiceStudy{State: "few", Days: 90, N: 6} })
		b.has(l.Few, l.FewSub(90, 6))
		b.with("c7", func(c *desk.Chat) { c.Learn = &desk.VoiceStudy{State: "ready", On: "mac"} })
		b.has(l.There["mac"][1], l.Here)
		if b.tt.HasText(l.Use) || b.tt.HasText(l.Title) {
			t.Errorf("%q", b.tt.Texts())
		}
		b.with("c7", func(c *desk.Chat) { c.Learn = &desk.VoiceStudy{State: "few", Days: 90, N: 6} })
		b.click(w.Write)
		if b.m.chatOf("c7").Learn != nil {
			t.Error("it still says that there is too little")
		}
		b.has(w.Save)
	}
}

// An older shikigami does not know of it.
func TestSpeakUnknown(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	x := b.m.snap.Peek()
	x.Usual = nil
	b.m.snap.Set(x)
	b.tune("c7")
	if b.tt.HasText(b.m.T.Tune.Speak.Item) {
		t.Errorf("%q", b.tt.Texts())
	}
}

// TestSpeakShots draws it when SHOTS names a folder.
func TestSpeakShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	own := map[string]string{
		"zh-Hans": "一条不超过 15 个字，说不完就分两三条\n不用句号，答应的事只回「行」\n几点集合 → 七点半 / 桥头见",
		"en":      "Under eight words. More to say: a second line.\nNo full stops.\nWhen do we meet → half seven / at the bridge",
		"ja":      "一文は短く、句点なし\n何時集合？ → 7 時半 / 橋のところで",
		"es":      "Menos de ocho palabras, sin punto final\n¿A qué hora? → siete y media / en el puente",
	}
	wants := map[string]string{"zh-Hans": "开玩笑可以接一句，别聊装备价格", "en": "Joke back, but no talk about prices", "ja": "冗談には一言返す。値段の話はしない", "es": "Sigue las bromas, sin hablar de precios"}
	play := func(b *bench, name string) {
		w, tag := b.m.T.Tune.Speak, b.m.T.Locale
		b.tune("c7")
		shoot(t, dir+"/speak-1-"+name+".png", b.tt.Image())
		b.click(w.Item)
		text := wants[tag]
		b.with("c7", func(c *desk.Chat) { c.Wish = &text })
		shoot(t, dir+"/speak-2-"+name+".png", b.tt.Image())
		b.with("c7", func(c *desk.Chat) { c.Voice = &desk.ChatVoice{Text: own[tag], Before: "x"} })
		shoot(t, dir+"/speak-3-"+name+".png", b.tt.Image())
		b.click(w.Edit + " " + w.This[1])
		shoot(t, dir+"/speak-4-"+name+".png", b.tt.Image())
		b.click(w.Cancel)
		b.click(w.Learn.Item)
		shoot(t, dir+"/speak-5-"+name+".png", b.tt.Image())
		b.click(w.Learn.Use)
		shoot(t, dir+"/speak-6-"+name+".png", b.tt.Image())
	}
	for _, dark := range []bool{false, true} {
		b := open(t, demo.Normal, pageChats)
		b.tt = ui.NewTester(b.m.Main, 1080, 760)
		b.tt.SetDark(dark)
		b.settle()
		play(b, map[bool]string{false: "mac", true: "mac-dark"}[dark])
	}
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageChats, tag, Remote{})
			b.m.chatTab.Set(1)
			b.settle()
			play(b, "phone-"+tag)
			phoneOff()
		})
	}
}
