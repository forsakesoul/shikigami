package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestWeCom(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	w := b.m.T.WeCom
	b.has(w.Name+b.m.T.Apps.Beta, w.RowOff)
	b.click(w.See + " " + w.Name)
	b.has(w.Note, w.Switch)
	b.click(w.Switch)
	// Nothing came yet: it says so, and what to switch on.
	b.has(w.None, w.Steps[0], w.Steps[1], w.Still)

	copied := ""
	old := clip
	clip = func(text string) { copied = text }
	defer func() { clip = old }()
	b.click(w.Look)
	b.has("Is the build out?", "Owen: Who has the notes?", w.Drafting, w.Kinds["image"], w.NoDraft["unread"], w.Groups)
	b.click(w.Copy + " Lin")
	if copied != "🤖 It went out this morning." {
		t.Errorf("copied %q", copied)
	}
	b.has(w.Copied)
	b.click(w.Done + " Lin")
	if n := len(b.m.snap.Peek().WeCom.Items); n != 2 {
		t.Error("still there:", n)
	}
	b.click("Lunch")
	if !b.m.snap.Peek().WeCom.Groups[1].On {
		t.Error("the group is not chosen")
	}
}

// What the user typed leaves without the mark for AI.
func TestWeComOwnWords(t *testing.T) {
	b := open(t, demo.Normal, pageWeCom)
	w, copied, old := b.m.T.WeCom, "", clip
	clip = func(text string) { copied = text }
	defer func() { clip = old }()
	b.alter(func(s *desk.Snapshot) { s.WeCom = demo.Relayed(b.d.Now()) })
	b.settle()
	if err := b.tt.Click(w.Write + " Mara"); err != nil {
		t.Fatal(err)
	}
	b.tt.Type("I will look")
	b.settle()
	b.click(w.Copy + " Mara")
	if copied != "I will look" {
		t.Errorf("copied %q", copied)
	}
}

// SHOTS=dir draws the page, to look at.
func TestWeComShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		b := open(t, demo.Normal, pageWeCom)
		b.speak(lang)
		b.tt.Resize(1080, 900)
		for name, x := range map[string]*desk.Relay{"none": {Installed: true, On: true, Found: "none", Looked: b.d.Now()}, "some": demo.Relayed(b.d.Now())} {
			b.alter(func(s *desk.Snapshot) { s.WeCom = x })
			b.settle()
			f, err := os.Create(filepath.Join(dir, "wecom-"+name+"-"+lang+".png"))
			if err != nil {
				t.Fatal(err)
			}
			if err := png.Encode(f, b.tt.Image()); err != nil {
				t.Fatal(err)
			}
			f.Close()
		}
	}
}

// An older shikigami does not know it: nothing of it shows.
func TestWeComUnknown(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.alter(func(s *desk.Snapshot) { s.WeCom = nil })
	b.settle()
	for _, s := range b.tt.Texts() {
		if s == b.m.T.WeCom.Name+b.m.T.Apps.Beta {
			t.Error("it shows")
		}
	}
}
