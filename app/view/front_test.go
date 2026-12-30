package view

import (
	"context"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// fronted connects the made-up bot.
func (b *bench) fronted() {
	b.Helper()
	if _, err := b.d.Join(context.Background(), desk.FrontBot, "take", ""); err != nil {
		b.Fatal(err)
	}
	b.settleFor(50 * time.Millisecond)
}

func TestFront(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	w := b.m.T.Front
	b.has(w.Bot+b.m.T.Apps.Beta, w.RowOff)
	b.click(w.Connect + " " + w.Bot)
	b.has(b.m.T.Apps.Steps.Title(b.m.appName(desk.FrontBot)))
	b.click(b.m.T.Cancel)
	b.fronted()
	b.has(w.Waits(3))
	b.click(b.m.T.WeCom.See + " " + w.Name)
	b.has(w.Note, "It closes when I open a file", w.Why["owner"], w.Drafting, w.OnlyAsked, "Yes, I am a bot. An AI drafts the answers.")
	of := func(id string) desk.FrontItem {
		return find(b.m.snap.Peek().Front.Items, func(i desk.FrontItem) bool { return i.ID == id })
	}
	// Nothing goes out before the user presses Send, and then with the mark.
	if of("fi1").State != "open" {
		t.Fatal("it was sent")
	}
	b.click(w.Send + " Karl")
	if x := of("fi1"); x.State != "sent" || x.Said != "🤖 Which version do you have?" {
		t.Errorf("sent %+v", x)
	}
	b.click(w.Back + " Karl")
	b.has(w.TakenBack)
	b.click(w.Done + " Mara")
	if of("fi2").ID != "" {
		t.Error("still there")
	}
	b.click("Otter testers")
	b.click(w.Pause)
	if x := b.m.snap.Peek().Front; !x.Groups[1].On || !x.Paused {
		t.Errorf("group %v, paused %v", x.Groups[1].On, x.Paused)
	}
	b.has(w.LevelSub, w.Levels["me"], "answers.md", w.FilesSub, w.RepoSub)
	old := pickFile
	pickFile = func(string) string { return "/Users/nora/otter/more.md" }
	defer func() { pickFile = old }()
	b.click(w.AddFile)
	b.has("more.md")
	b.click(w.Remove + " answers.md")
	if x := b.m.snap.Peek().Front.Files; len(x) != 1 || x[0].Path != "/Users/nora/otter/more.md" {
		t.Errorf("files %v", x)
	}
}

// What the user typed is theirs.
func TestFrontOwnWords(t *testing.T) {
	b := open(t, demo.Normal, pageFront)
	w := b.m.T.Front
	b.fronted()
	if err := b.tt.Click(w.Write + " Mara"); err != nil {
		t.Fatal(err)
	}
	b.tt.Type("Write me, please")
	b.settle()
	b.click(w.Send + " Mara")
	x := find(b.m.snap.Peek().Front.Items, func(i desk.FrontItem) bool { return i.ID == "fi2" })
	if x.Said != "Write me, please" {
		t.Errorf("sent %q", x.Said)
	}
}

// An older shikigami does not know it: nothing of it shows.
func TestFrontUnknown(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.alter(func(s *desk.Snapshot) { s.Front = nil })
	b.settle()
	if slices.Contains(b.tt.Texts(), b.m.T.Front.Bot+b.m.T.Apps.Beta) {
		t.Error("it shows")
	}
}

// SHOTS=dir draws the page, to look at.
func TestFrontShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		b := open(t, demo.Normal, pageFront)
		b.speak(lang)
		b.tt.Resize(1080, 2400)
		for name, x := range map[string]*desk.Front{"none": {}, "some": demo.Fronted(b.d.Now())} {
			b.alter(func(s *desk.Snapshot) { s.Front = x })
			b.settle()
			f, err := os.Create(filepath.Join(dir, "front-"+name+"-"+lang+".png"))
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

// A problem is published only by the button, with what the user made of it.
func TestFrontCases(t *testing.T) {
	b := open(t, demo.Normal, pageFront)
	w := b.m.T.Front
	b.fronted()
	of := func(id string) desk.FrontCase {
		return find(b.m.snap.Peek().Front.Cases, func(c desk.FrontCase) bool { return c.ID == id })
	}
	b.has(w.Cases, w.CasesSub, w.Known("#7 Silent after sleep (open)"), "Wrong time zone", w.Direct, w.Fixer)
	b.click(w.Open + " Closes on large files")
	if x := of("fc1"); x.State != "open" || x.Title != "Closes on large files" || x.Text == "" {
		t.Errorf("reported %+v", x)
	}
	b.click(w.Add(7) + " No sound")
	if x := of("fc2"); x.State != "open" || x.Number != 7 {
		t.Errorf("added %+v", x)
	}
	b.click(w.Direct)
	if !b.m.snap.Peek().Front.Direct {
		t.Error("not direct")
	}
}
