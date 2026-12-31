package view

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// Right after the start it asks what else to bring in, and it can be taken back.
func TestBringIn(t *testing.T) {
	b := open(t, demo.Empty, pageMemory)
	w := b.m.T
	n, r := w.Notes, w.Bring
	b.click(n.Start + " " + n.Title)
	b.click(w.Ask[desk.NotesStart].Yes)
	b.has(r.Ask, r.Kinds["claude"], r.Files(24))
	if b.tt.HasText(r.Read) {
		t.Error("it can be read before anything is ticked")
	}
	b.click(r.Kinds["claude"])
	b.click(r.Read)
	b.has("tea-shop · "+r.Kinds["claude"], r.Of(1, 2), r.Merged(2))
	if b.tt.HasText("Descale the kettle on Mondays") {
		t.Error("single ones show before the group is opened")
	}
	b.click(r.Show + " tea-shop · " + r.Kinds["claude"])
	b.has("Descale the kettle on Mondays", r.Whys["project"])
	b.click(r.All + " tea-shop · " + r.Kinds["claude"])
	b.has(r.Of(2, 2))
	b.click(r.Take(2))
	b.has(w.Ask[desk.BringTake].Title("2"))
	b.click(w.Ask[desk.BringTake].Yes)
	b.has(r.Added(2), n.Count(3))
	id := b.m.snap.Peek().Notes.Batches[0].ID
	at, _ := time.ParseInLocation("20060102-150405", id, time.Local)
	b.click(r.Undo + " " + at.Format("01-02 15:04"))
	b.click(w.Ask[desk.BringUndo].Yes)
	b.has(r.Removed(2), n.Count(1))
}

// A folder and a file come from the panel of the system, a text from the field.
func TestBringFromElsewhere(t *testing.T) {
	was := pickNotes
	defer func() { pickNotes = was }()
	var asked []bool
	pickNotes = func(_ string, folder bool) string { asked = append(asked, folder); return "/x/notes" }
	b := open(t, demo.Normal, pageMemory)
	r := b.m.T.Bring
	b.click(r.Go + " " + r.Title)
	b.click(r.Folder)
	b.has(r.Kinds["folder"])
	b.click(r.Web)
	b.has(r.Kinds["web"])
	if len(asked) != 2 || !asked[0] || asked[1] {
		t.Errorf("asked %v", asked)
	}
	b.click(r.NotNow)
	b.has(r.Sub)
	if tooMuch(strings.Repeat("茶", mostPasted)) || !tooMuch(strings.Repeat("🍵", mostPasted/2+1)) {
		t.Error("the length is not counted as the service does")
	}
}

func bigImport() *desk.NotesImport {
	x := &desk.NotesImport{Read: true, Ticked: 212, Merged: 12, Already: 3, Open: "g1",
		Secrets: []desk.NotesLost{{From: "~/.claude/projects/tea-shop/memory/wifi.md", Count: 2}}, Personal: []desk.NotesLost{{From: "~/notes/papers.md", Count: 1}},
		Entries:   []desk.NotesEntry{{ID: "a", Title: "Descale the kettle on Mondays", On: true}, {ID: "b", Title: "The shop opens in March", Why: "project"}, {ID: "c", Title: "Buy tiles today", Why: "temp"}},
		Conflicts: []desk.NotesConflict{{ID: "f", Title: "Fridge", Old: "At 7 degrees.", New: "At 4 degrees.", Pick: "old"}}}
	for i := range 20 {
		x.Groups = append(x.Groups, desk.NotesGroup{ID: "g" + itoa(i), Kind: "claude", Name: "project-" + itoa(i), Count: 3, On: i % 3})
	}
	return x
}

// With very many there are groups, not rows without an end.
func TestBringMany(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	r := b.m.T.Bring
	b.noted(&desk.Notes{State: "local", Import: bigImport()})
	b.has(r.More(20-groupsShown), r.Same, "At 7 degrees.", "At 4 degrees.", r.Picks["new"], r.Take(212))
	if b.tt.HasText("project-19 · " + r.Kinds["claude"]) {
		t.Error("all groups show at once")
	}
	b.click(r.More(20 - groupsShown))
	b.has("project-19 · " + r.Kinds["claude"])
}

// SHOTS=dir draws them, to look at.
func TestBringShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	from := &desk.NotesImport{Sources: []desk.NotesSource{{ID: "claude", Kind: "claude", Count: 1091, On: true}, {ID: "codex", Kind: "codex", Count: 229}, {ID: "claude-md", Kind: "claude-md", Count: 2}, {ID: "f", Kind: "folder", Name: "vault", Count: 40, On: true}}}
	for _, lang := range []string{"zh-Hans", "es"} {
		b := open(t, demo.Normal, pageMemory)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.settle()
		for name, x := range map[string]*desk.Notes{
			"from": {State: "local", Dir: "~/.local/share/memory-use/notes", Import: from},
			"what": {State: "local", Dir: "~/.local/share/memory-use/notes", Import: bigImport()},
			"done": {State: "synced", Repo: "kim/my-notes", Dir: "~/my-notes", Count: 250, Last: time.Now(), Ended: &desk.NotesEnded{Added: 212}, Batches: []desk.NotesBatch{{ID: "20261231-180405", Count: 212}}},
		} {
			b.tt = ui.NewTester(b.m.Main, 1000, map[string]float32{"what": 1900}[name]+640)
			b.settle()
			b.noted(x)
			b.tt.Advance(time.Second)
			shoot(t, filepath.Join(dir, "bring-"+name+"-"+lang+".png"), b.tt.Image())
		}
	}
}
