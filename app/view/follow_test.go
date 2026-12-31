package view

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) followed(id string) (desk.Follow, bool) {
	for _, f := range b.m.snap.Peek().Follow {
		if f.ID == id {
			return f, true
		}
	}
	return desk.Follow{}, false
}

// Another time is one that is offered or the user's own words, and what is not
// understood changes nothing and is said.
func TestFollowMove(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	was, _ := b.followed("lark:1")
	b.m.Do(desk.Action{Do: desk.FollowMove, ID: was.ID, Text: "whenever"})
	b.settle()
	if f, _ := b.followed("lark:1"); !f.Due.Equal(was.Due) {
		t.Fatal("moved to nowhere")
	}
	if got := b.m.words(&desk.Unclear{Say: "几点问？"}); got != "几点问？" {
		t.Error(got)
	}
	b.m.Do(desk.Action{Do: desk.FollowMove, ID: was.ID, Text: was.Times[1]})
	b.settle()
	if f, _ := b.followed("lark:1"); f.Due.Local().Format("15:04") != "14:00" {
		t.Error(f.Due)
	}
	b.m.Do(desk.Action{Do: desk.FollowSkip, ID: "lark:2"})
	b.settle()
	if f, _ := b.followed("lark:2"); midnightOf(f.Due) != midnightOf(time.Now()).AddDate(0, 0, 2) {
		t.Error(f.Due)
	}
}

// The button has the times in a menu, and a field for the user's own words.
func TestFollowMenu(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Follow
	pick := func(id, item string) desk.Follow {
		f, _ := b.followed(id)
		b.click(b.on(f))
		b.click(w.Move + " " + f.Name)
		b.has(item)
		b.click(item)
		return f
	}
	was := pick("lark:1", w.Other)
	field := w.Move + ": " + was.Name
	b.click(field)
	b.tt.Type(was.Times[1])
	b.settle()
	b.click(b.m.T.Memory.Save)
	if f, _ := b.followed("lark:1"); f.Due.Local().Format("15:04") != "14:00" {
		t.Error(f.Due)
	}
}

// Without any there is one line on how to get there; an older service has no place for it.
func TestNoFollows(t *testing.T) {
	b := open(t, demo.Empty, pageDates)
	b.has(words.For("zh-Hans").Follow.Hint)
	x := b.m.snap.Peek()
	x.Follow = nil
	b.m.snap.Set(x)
	b.settle()
	if b.tt.HasText(words.For("zh-Hans").Follow.Hint) {
		t.Error("offered by a service that does not know it")
	}
	b = open(t, demo.Paused, pageDates)
	f, _ := b.followed("lark:1")
	b.click(b.on(f))
	b.has("已暂停，恢复后再问")
}

// A phone has no page of dates, so it is on the first one, and only if there is something.
func TestFollowsOnPhone(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
	b.tt = ui.NewTester(func() { b.m.Phone(Remote{}) }, 390, 2600)
	b.settle()
	b.has("到点帮你问", "对账接口好了没")
	f, _ := b.followed("lark:1")
	b.click("不问了 " + f.Name)
	if _, there := b.followed("lark:1"); there {
		t.Error("still to be asked")
	}
	if phone(t, demo.Empty, pageHome, "zh-Hans", Remote{}).tt.HasText("到点帮你问") {
		t.Error("an empty frame")
	}
}

func TestFollowShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
	b.tt = ui.NewTester(func() { b.m.Phone(Remote{}) }, 390, 2200)
	b.settle()
	b.tt.Advance(time.Second)
	shoot(t, filepath.Join(dir, "follow-phone.png"), b.tt.Image())
}
