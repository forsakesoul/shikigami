package view

import (
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The overview asks only when the next session would wait for it, the settings
// until it is done.
func TestFolder(t *testing.T) {
	for _, tag := range words.Tags {
		for _, x := range []struct {
			page   string
			folder string
			shown  bool
		}{{pageHome, "", false}, {pageHome, "open", false}, {pageHome, "needed", true}, {pageSettings, "", false}, {pageSettings, "open", true}, {pageSettings, "needed", true}} {
			b := open(t, demo.Normal, x.page)
			b.speak(tag)
			b.tt = ui.NewTester(b.m.Main, 1080, 5000) // all of it, without scrolling
			b.alter(func(s *desk.Snapshot) { s.Folder = x.folder })
			b.settle()
			w := b.m.T.Folder
			if b.tt.HasText(w.Title) != x.shown {
				t.Fatalf("%s: page %v, %q: shown %v", tag, x.page, x.folder, !x.shown)
			}
			if !x.shown {
				continue
			}
			b.click(w.Go)
			if b.tt.HasText(w.Title) {
				t.Error(tag, x.page, "is still there")
			}
		}
	}
}

func TestFolderShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		page       string
		w          float32
	}{{"folder", "zh-Hans", pageHome, 1080}, {"folder-es", "es", pageHome, 860}, {"folder-set", "zh-Hans", pageSettings, 1080}, {"folder-set-ja", "ja", pageSettings, 860}} {
		b := open(t, demo.Normal, x.page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, x.w, 2400)
		b.settle()
		b.alter(func(s *desk.Snapshot) { s.Folder = "needed" })
		b.settle()
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
