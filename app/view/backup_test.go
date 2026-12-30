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
	b := open(t, demo.Normal, pageSettings)
	w := b.m.T.Backup
	b.tt = ui.NewTester(b.m.Main, 1080, 3400)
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

// SHOTS=dir draws it, to look at.
func TestBackupShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	for _, lang := range []string{"zh-Hans", "es"} {
		b := open(t, demo.Normal, pageSettings)
		b.d.Speak(lang)
		b.m.Speak(words.For(lang))
		b.m.unfold("backup")
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 3400)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, "backup-"+lang+".png"), b.tt.Image())
	}
}
