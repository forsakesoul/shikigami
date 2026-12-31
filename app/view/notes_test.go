package view

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) noted(x *desk.Notes) {
	b.Helper()
	b.alter(func(s *desk.Snapshot) { s.Notes = x })
}

// startNotes begins them where everything is connected, and goes to their page.
func (b *bench) startNotes() {
	b.Helper()
	w := b.m.T
	b.m.Go(pageSettings)
	b.settle()
	b.has(w.Fit.Notes)
	b.click(w.Notes.Start + " " + w.Notes.Title)
	b.click(w.Ask[desk.NotesStart].Yes)
	b.m.Go(pageMemory)
	b.settle()
}

// From nothing to synced, each step with a press and a yes.
func TestNotesFromNothing(t *testing.T) {
	b := open(t, demo.Empty, pageMemory)
	w := b.m.T
	n := w.Notes
	if b.tt.HasText(n.Lead) {
		t.Error("the page of memory shows notes that are not in use")
	}
	b.startNotes()
	b.has(n.Here, n.Alone, n.AloneSub)
	b.click(n.Connect)
	b.has(n.Pick, "demo/website", n.EmptyRepo)
	b.click(n.Use + " demo/my-notes")
	b.has(w.Ask[desk.NotesConnect].Title("demo/my-notes"))
	b.click(w.Ask[desk.NotesConnect].Yes)
	b.has(n.Synced+" · demo/my-notes", n.SyncNow)
}

func TestNotesSayWhy(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	n := b.m.T.Notes
	for why, said := range n.Problems {
		b.noted(&desk.Notes{State: "synced", Dir: "~/notes", Repo: "kim/notes", Count: 4, Waiting: 2, Problem: why})
		b.has(n.NotSynced+" · kim/notes", n.Never+" · "+n.Waiting(2), said)
		again := n.Fix[why]
		if again == "" {
			again = n.SyncNow
		}
		if got, want := b.tt.HasText(again), why != "conflict" && why != "target"; got != want {
			t.Errorf("%s: %q shown is %v", why, again, got)
		}
	}
	for what, said := range n.Troubles {
		b.noted(&desk.Notes{State: "local", Trouble: &desk.NotesTrouble{What: what}})
		b.has(said)
	}
	b.noted(&desk.Notes{State: "local", Trouble: &desk.NotesTrouble{What: "connect", Why: "public"}})
	b.has(n.Troubles["connect"] + b.m.T.Space + n.Whys["public"])
}

func TestNotesWhileItGoesOn(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	n := b.m.T.Notes
	for doing, said := range n.Doing {
		b.noted(&desk.Notes{State: "none", Doing: doing})
		b.has(said)
		if b.tt.HasText(n.Start) {
			t.Errorf("%s: it can be started twice", doing)
		}
	}
	b.noted(&desk.Notes{State: "local", Doing: "login", Code: "AB12-CD34"})
	b.has("AB12-CD34", n.Code, n.Stop)
	b.noted(&desk.Notes{State: "failed", Said: "PermissionError"})
	b.has(n.Broken, "PermissionError", b.m.T.AI.Again)
	b.noted(&desk.Notes{State: "old"})
	b.has(n.Old, n.Update)
	// Nothing is said while it is not known, or where there is nothing to say.
	for _, x := range []*desk.Notes{nil, {State: "looking"}} {
		b.noted(x)
		if b.tt.HasText(n.Title) {
			t.Errorf("%+v shows", x)
		}
	}
}

// What the service sends, as it writes it.
func TestNotesRead(t *testing.T) {
	var x desk.Snapshot
	if err := json.Unmarshal([]byte(`{"notes":{"state":"local","picking":true,"repos":[{"name":"kim/n","empty":true}],"dir":"~/n","count":3,"repo":"","waiting":1,"problem":"","last":"2026-12-30T08:00:00.000Z","trouble":{"what":"connect","why":"public"}}}`), &x); err != nil {
		t.Fatal(err)
	}
	n := x.Notes
	if n == nil || n.State != "local" || !n.Picking || !n.Repos[0].Empty || n.Count != 3 || n.Last.IsZero() || n.Trouble.Why != "public" {
		t.Errorf("%+v", n)
	}
}

// SHOTS=dir draws them, to look at.
func TestNotesShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	repos := []desk.NotesRepo{{Name: "kim/my-notes", Empty: true}, {Name: "kim/website"}, {Name: "kim/recipes"}}
	for _, lang := range []string{"zh-Hans", "es"} {
		b := open(t, demo.Normal, pageMemory)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.settle()
		for name, x := range map[string]*desk.Notes{
			"none":   {State: "none"},
			"login":  {State: "local", Dir: "~/.local/share/memory-use/notes", Count: 12, Doing: "login", Code: "AB12-CD34"},
			"pick":   {State: "local", Dir: "~/.local/share/memory-use/notes", Count: 12, Picking: true, Repos: repos, Trouble: &desk.NotesTrouble{What: "connect", Why: "public"}},
			"synced": {State: "synced", Dir: "~/my-notes", Count: 38, Repo: "kim/my-notes", Waiting: 2, Problem: "login", Last: time.Now().Add(-26 * time.Hour)},
		} {
			b.tt = ui.NewTester(b.m.Main, 1000, 640)
			b.settle()
			b.noted(x)
			b.tt.Advance(time.Second)
			shoot(t, filepath.Join(dir, "notes-"+name+"-"+lang+".png"), b.tt.Image())
		}
	}
}
