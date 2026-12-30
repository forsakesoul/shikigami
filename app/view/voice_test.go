package view

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// The Skill that gives replies their voice is chosen in the settings; one that
// cannot be used says why, and an older shikigami shows nothing of it.
func TestVoice(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 2600) // it is far down a long page
	b.settle()
	voice := func() *desk.Voice { return b.m.snap.Peek().Voice }
	words := b.m.T.Voice
	b.has(words.Setting, words.Sub, words.Default)
	b.click(words.Default)
	b.click("team-voice")
	if x := voice(); !x.On || x.Name != "team-voice" {
		t.Fatalf("%+v", x)
	}
	b.click("team-voice")
	b.click(words.Default)
	if voice().On {
		t.Fatal("still on")
	}
	// Chosen, and gone since: it stays in the choice.
	b.alter(func(x *desk.Snapshot) {
		x.Voice = &desk.Voice{On: true, Name: "lost", Path: "/tmp/lost/SKILL.md", State: "missing", Found: x.Voice.Found}
	})
	b.has(words.Broken(words.Why["missing"])+" /tmp/lost/SKILL.md", "lost")
	// Renamed where it is: the choice says the new name.
	b.alter(func(x *desk.Snapshot) { v := *x.Voice; v.Name = "found-again"; x.Voice = &v })
	b.has("found-again")
	b.alter(func(x *desk.Snapshot) { x.Voice = nil })
	if b.tt.HasText(words.Setting) {
		t.Error("shows for a shikigami that does not say")
	}
}
