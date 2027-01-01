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

// The copies are in the settings, each with a way back that says first what
// changes and what does not. The way back can be gone back on.
func TestBackup(t *testing.T) {
	b := within(t, demo.Normal, setDevices)
	w := b.m.T.Backup
	b.tt = ui.NewTester(b.m.Main, 1080, 5000)
	b.settle()
	b.has(w.Title, w.Daily, w.Newest(b.m.ago(b.m.snap.Peek().Backup.List[0].At)()))
	if b.tt.HasText(w.Goes) {
		t.Error("unfolded from the start")
	}
	b.click(w.Daily)
	b.has(w.Goes, w.Stays, "更新前 · 0.87.1")
	c := b.m.snap.Peek().Backup.List[1]
	when := c.At.Local().Format("01-02 15:04")
	b.click(w.Back + " " + when)
	b.has("恢复到 " + when + "？")
	if b.m.snap.Peek().Backup.Last != nil {
		t.Fatal("went back without a word")
	}
	b.click(b.m.T.Ask[desk.GoBack].Yes)
	b.has(w.Went(when), w.Whys["back"]+" · 0.88.0")
	b.alter(func(s *desk.Snapshot) {
		s.Backup = &desk.Backup{Failed: true, List: []desk.Copy{{ID: "n", At: time.Now(), Why: "day", Version: "9.0.0", Newer: true, Gaps: true}}, Last: &desk.WentBack{At: time.Now(), To: time.Now(), Other: []string{"Slack"}}}
	})
	b.settle()
	b.has(w.Failed, w.Newer, w.Gaps, w.Other("Slack"))
	b.alter(func(s *desk.Snapshot) { s.Backup = &desk.Backup{} })
	b.settle()
	b.has(w.None)
	b.alter(func(s *desk.Snapshot) { s.Backup = nil }) // an older service
	b.settle()
	if b.tt.HasText(w.Daily) {
		t.Error("shown without a service that has it")
	}
}

// One file to take along: two times the same password to save it, the right one
// to open it, and a question before anything changes.
func TestBackupFile(t *testing.T) {
	from, to := copyFrom, copyTo
	defer func() { copyFrom, copyTo = from, to }()
	copyFrom = func(string, string) string { return "/Users/nora/old.sgbackup" }
	copyTo = func(_, _, name string) string { return "/Users/nora/" + name }
	b := within(t, demo.Normal, setDevices)
	w := b.m.T.Backup
	b.tt = ui.NewTester(b.m.Main, 1080, 5000)
	b.settle()
	enter := func(field, text string) {
		b.click(field)
		b.tt.Type(text)
		b.settle()
	}
	b.click(w.Save)
	b.has(w.SaveSub)
	enter(w.Password, "short")
	b.click(w.Save)
	b.has(w.Short)
	enter(w.Password, " and longer")
	b.click(w.Save)
	b.has(w.Differ)
	enter(w.Again, "short and longer")
	b.click(w.Save)
	b.has(b.m.T.Done[desk.SaveCopy](""))
	if b.m.packing.Peek() != nil {
		t.Fatal("the dialog stays")
	}

	b.click(w.Open)
	enter(w.Password, "wrong")
	b.click(w.Next)
	b.has(w.Wrong)
	b.m.packing.Set(nil)
	b.settle()
	b.click(w.Open)
	enter(w.Password, demo.Password)
	b.click(w.Next)
	q := b.m.question.Peek()
	if q == nil || q.Action.Text != "" || b.m.snap.Peek().Backup.Last != nil {
		t.Fatalf("no question, or the password is kept, or it is done already: %+v", q)
	}
	b.click(b.m.T.Ask[desk.OpenCopy].Yes)
	b.has(w.Moved, w.People(21, 24, false))
	for err, say := range map[error]string{desk.ErrFile: w.NoFile, desk.ErrNewer: w.Newer, desk.ErrGone: b.m.T.Gone} {
		if got := b.m.copyTrouble(err); got != say {
			t.Errorf("%v: %q", err, got)
		}
	}
}

// SHOTS=dir draws it, to look at.
func TestBackupShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	for _, lang := range []string{"zh-Hans", "es"} {
		b := within(t, demo.Normal, setDevices)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.m.unfold("backup")
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 5000)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, "backup-"+lang+".png"), b.tt.Image())
		b.tt = ui.NewTester(b.m.Main, 900, 640)
		b.m.packing.Set(&packing{save: true, path: "/x"})
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, "backup-save-"+lang+".png"), b.tt.Image())
	}
}
