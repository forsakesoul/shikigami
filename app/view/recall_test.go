package view

import (
	"image/png"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The card begins with what brings somebody back to mind, four at first.
func TestMoments(t *testing.T) {
	b := tall(t)
	w := b.m.T.Recall
	b.click("林知夏")
	k := b.known("p1")
	b.has(k.Gist.Text, k.Moments[0].Text, k.Moments[3].Text, w.Likely, w.More(2))
	if b.tt.HasExactText(k.Moments[5].Text) {
		t.Error("all of them show at once")
	}
	b.click(w.More(2))
	b.has(k.Moments[5].Text, w.Less)
	b.click(k.Moments[1].Text)
	b.has(w.Them+k.Moments[1].Quote[0].Text, w.You+k.Moments[1].Quote[1].Text)
	b.click(w.First + " " + k.Moments[1].Text)
	if x := b.known("p1").Moments[0]; x.ID != "m1" || !x.First {
		t.Fatalf("%+v", x)
	}
	b.click(k.Moments[1].Text)
	b.click(w.Delete + " " + k.Moments[1].Text)
	if n := len(b.known("p1").Moments); n != 5 {
		t.Fatal(n)
	}
	b.click(b.m.T.Undo)
	if n := len(b.known("p1").Moments); n != 6 {
		t.Fatal(n)
	}
	b.m.note(desk.Action{Do: desk.NoteSet, ID: "p1", Tag: "recall", Text: "一起修过投影仪"})
	b.settle()
	b.has("一起修过投影仪")
}

// A number can be copied, confirmed, and shows what it is from and what it was before.
func TestReach(t *testing.T) {
	b := tall(t)
	w := b.m.T.Recall
	b.click("林知夏")
	b.has(w.Reach, "138 0000 1234", "zhixia@example.com", w.Maybe)
	if b.tt.HasText("139 0000 5678") {
		t.Error("the old one shows at once")
	}
	b.click(w.Whats["phone"] + " 138 0000 1234")
	b.has("139 0000 5678")
	b.click(w.Whats["email"] + " zhixia@example.com")
	b.click(w.Is + " zhixia@example.com")
	if !b.known("p1").Contacts[1].Sure {
		t.Error("not confirmed")
	}
	b.click(w.Whats["phone"] + " 138 0000 1234")
	b.click(w.Delete + " 138 0000 1234")
	if n := len(b.known("p1").Contacts); n != 2 {
		t.Fatal(n)
	}
}

func TestBrought(t *testing.T) {
	k := desk.Known{Moments: []desk.Impression{{Text: "在清迈开了家陶瓷店"}, {Text: "上次一起吃火锅", Quote: []desk.Quoted{{Text: "毛肚归你"}}}}, Gist: desk.Gist{Text: "爬山认识的"}}
	for q, want := range map[string]string{"清迈": "在清迈开了家陶瓷店", "去清迈开店的那个是谁": "在清迈开了家陶瓷店", "爬山": "爬山认识的", "会弹钢琴的那个": "", "": "", "谁": ""} {
		if got := brought(k, q); got != want {
			t.Errorf("%s: %q", q, got)
		}
	}
	en := desk.Known{Moments: []desk.Impression{{Text: "Opened a pottery shop in Chiang Mai"}}}
	if brought(en, "who is the one with the shop in Chiang Mai") == "" || brought(en, "the one who plays piano") != "" {
		t.Error("in English")
	}
}

// Somebody is found by an impression, which then shows in the list.
func TestFoundByMoment(t *testing.T) {
	b := tall(t)
	b.click(b.m.T.Net.List)
	b.click(b.m.T.Net.Search)
	b.tt.Type("清迈")
	b.settle()
	b.has("林知夏", b.known("p1").Moments[1].Text)
}

// The name of a group never stands on a picture or a name.
func TestRoomNames(t *testing.T) {
	at := func(id string, x, y float32) spot {
		return spot{k: desk.Known{ID: id, Name: "某某某"}, x: x, y: y, r: 20}
	}
	c := &chart{cx: 0, cy: 400, spots: []spot{at("a", 100, 100), at("b", 500, 100), at("c", 300, 100)}}
	line := []pt{{120, 100}, {480, 100}}
	got, ok := c.roomAt(line, 80, nil)
	if !ok || got.hits(box{277, 77, 323, 123}, 0) || got.hits(box{77, 77, 123, 123}, 0) {
		t.Fatal(got, ok)
	}
	if next, ok := c.roomAt(line, 80, []box{got}); ok && next.hits(got, 0) {
		t.Fatal(next)
	}
	c.spots = append(c.spots, at("d", 200, 100), at("e", 400, 100))
	if got, ok := c.roomAt(line, 80, nil); ok {
		t.Fatal(got)
	}
}

func TestRecallShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	shot := func(b *bench, name string) {
		f, err := os.Create(dir + "/" + name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if err := png.Encode(f, b.tt.Image()); err != nil {
			t.Fatal(err)
		}
	}
	for _, lang := range []string{"zh-Hans", "es", "ja", "en"} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.m.Go(pagePeople)
		b.settle()
		b.m.openCard = "p1"
		b.tt = ui.NewTester(b.m.Main, 1080, 860)
		b.tt.SetDark(slices.Contains([]string{"es", "ja"}, lang))
		b.settle()
		shot(b, "card-"+lang)
		b.m.openCard = "p1"
		b.tt = ui.NewTester(b.m.Main, 1080, 1500)
		b.settle()
		shot(b, "tall-"+lang)
		if lang == "zh-Hans" {
			b.click(b.known("p1").Moments[1].Text)
			shot(b, "card-open")
			b.m.openCard = "wechat:p6"
			b.tt = ui.NewTester(b.m.Main, 1080, 860)
			b.settle()
			shot(b, "graph-room")
			b.m.Go(pageDates)
			b.settle()
			shot(b, "birthday")
			b.m.Go(pagePeople)
		}
		b.m.openCard = "p3"
		b.tt = ui.NewTester(b.m.Main, 1080, 860)
		b.settle()
		shot(b, "there-"+lang)
	}
}

// What somebody said about themselves: how to write to them says at once where
// it is from, and all of it can be changed, taken away and written by hand.
func TestOwn(t *testing.T) {
	b := tall(t)
	w := b.m.T.Recall
	b.click("林知夏")
	own := b.known("p1").Own
	month, day := monthDay(own[0].Text)
	b.has(w.About, w.Day(month, day), w.Whats["habit"], own[1].Text, dotted(b.m.T.Net.Apps["lark"], own[1].At.Local().Format("2006-01-02")))
	b.click(w.Whats["habit"] + " " + own[1].Text)
	b.has(w.Them + own[1].Quote[0].Text)
	b.click(w.Delete + " " + own[1].Text)
	if n := len(b.known("p1").Own); n != 1 {
		t.Fatal(n)
	}
	b.m.note(desk.Action{Do: desk.NoteSet, ID: "p1", Tag: "habit", Text: "周三下午别找"})
	b.settle()
	b.has("周三下午别找")
	if m, d := monthDay("农历八月初三"); m != 0 || d != 0 {
		t.Error("a lunar day has no fixed date")
	}
	b.m.Go(pageDates)
	b.settle()
	b.m.turnTo(func(c *calendar) { c.At, c.Day = b.m.now.Peek().AddDate(0, 0, 1), true })
	b.settle()
	b.has(w.Birthday("林知夏"))
	b.m.note(desk.Action{Do: desk.NoteSet, ID: own[0].ID, Tag: "own"})
	b.settle()
	if b.shown(w.Birthday("林知夏")) {
		t.Error("still in the calendar")
	}
}

// The clock of somebody elsewhere, and a question that would reach them at
// night. Where the clocks agree nothing is said.
func TestThere(t *testing.T) {
	was := time.Local
	defer func() { time.Local = was }()
	time.Local, _ = time.LoadLocation("Asia/Shanghai")
	k := desk.Known{Zone: "Europe/London"}
	winter := time.Date(2026, 12, 23, 9, 30, 0, 0, time.Local)
	if at, ok := there(k, winter); !ok || at.Format("15:04") != "01:30" {
		t.Error(at, ok)
	}
	if at, ok := there(k, winter.AddDate(0, 7, 0)); !ok || at.Format("15:04") != "02:30" {
		t.Error(at, ok)
	}
	for _, zone := range []string{"", "Asia/Hong_Kong", "Nowhere/Else"} {
		if _, ok := there(desk.Known{Zone: zone}, winter); ok {
			t.Error(zone)
		}
	}
	b := tall(t)
	w := b.m.T.Recall
	f := desk.Follow{Who: "p3", State: "set", Due: winter}
	if got := b.m.followNote(f); got != w.Night("02:30") {
		t.Error(got)
	}
	f.Due = winter.Add(6 * time.Hour)
	if got := b.m.followNote(f); got != "" {
		t.Error(got)
	}
	f.Who, f.Due = "p1", winter
	if got := b.m.followNote(f); got != "" {
		t.Error(got)
	}
	b.click("Theo Lindqvist")
	b.has(w.There)
	b.click("林知夏")
	if b.shown(w.There) {
		t.Error("a clock for somebody here")
	}
}

