package view

import (
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

var late = desk.Late{Title: "式神落后 19 天了", Text: "新版多了：日报能从头读到尾了；日程能按周、按天看了；记忆：同一件事接成一件。想更新，跟 AI 说「更新式神」就行。", Can: true}

// It is said on the overview, is gone for good with a click, and is not said
// twice where the app offers a new version already.
func TestLate(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageHome)
		b.speak(tag)
		if b.tt.HasText(late.Title) {
			t.Error(tag, "says it to those who are up to date")
		}
		b.alter(func(x *desk.Snapshot) { x.Update = &desk.Update{Latest: "9.9.9", Late: &late} })
		b.settle()
		b.has(late.Title, late.Text)
		b.m.Updates.Set(Updates{Found: "9.9.9"})
		b.settle()
		if b.m.Updater != nil && b.tt.HasText(late.Title) {
			t.Error(tag, "says it beside the card")
		}
		b.m.Updates.Set(Updates{})
		b.settle()
		b.click(b.m.T.Update.Close)
		if b.tt.HasText(late.Title) {
			t.Error(tag, "is still there")
		}
	}
}

func TestLateShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, dark := range []bool{false, true} {
		b := open(t, demo.Normal, pageHome)
		b.speak("zh-Hans")
		b.tt = ui.NewTester(b.m.Main, 1080, 620)
		b.tt.SetDark(dark)
		b.settle()
		b.alter(func(x *desk.Snapshot) { x.Update = &desk.Update{Latest: "9.9.9", Late: &late} })
		b.settle()
		name := "late"
		if dark {
			name = "late-dark"
		}
		shoot(t, dir+"/"+name+".png", b.tt.Image())
	}
}
