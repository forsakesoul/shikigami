package view

import (
	"os"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The setting shows what others will see, holds at once, and is taken back below.
func TestMark(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1000, 2400)
	b.settle()
	w := b.m.T.Net
	b.has(w.MarkTitle, w.MarkOnSub, w.MarkWord+w.MarkOnEg, w.MarkOffSub, w.MarkOffEg)
	b.click(w.MarkOn)
	if x := b.m.snap.Peek().Marks; x == nil || !x.On {
		t.Fatalf("%+v", x)
	}
	b.has(w.MarkSet)
	b.click(b.m.T.Undo)
	if b.m.snap.Peek().Marks.On {
		t.Fatal("not taken back")
	}
}

func TestMarkOfOne(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 2400)
	b.settle()
	b.click("顾北辰")
	b.click(b.m.T.Recall.Rest)
	b.click(b.m.T.Net.MarkOn)
	if got := b.known("p2").Side("p2").Mark; got != "on" {
		t.Fatal(got)
	}
	b.click(b.m.T.Undo)
	if got := b.known("p2").Side("p2").Mark; got != "" {
		t.Fatal(got)
	}
}

func TestMarkOfGroup(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.m.note(desk.Action{Do: desk.NoteMark, Tag: "chats", ID: "c2", Text: "off"})
	b.settle()
	b.has(b.m.T.Net.MarkOff)
}

// An older service does not know of it.
func TestNoMarks(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	x := b.m.snap.Peek()
	x.Marks = nil
	b.m.snap.Set(x)
	b.settle()
	if b.tt.HasText(b.m.T.Net.MarkTitle) {
		t.Error("offered all the same")
	}
}

// The sample is what really goes out.
func TestMarkWord(t *testing.T) {
	src, err := os.ReadFile("../../src/mark.ts")
	if err != nil {
		t.Fatal(err)
	}
	for _, tag := range words.Tags {
		if w := words.For(tag).Net.MarkWord; w == "" || !strings.Contains(string(src), `"`+w+`"`) {
			t.Errorf("%s: %q", tag, w)
		}
	}
}
