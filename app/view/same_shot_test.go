package view

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// SHOTS=dir draws them, to look at.
func TestShareShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, project, work string
		w                         int
		dark, open                bool
	}{
		{"same-home", "zh-Hans", "星图", "把分支合进 test，部署测试环境", 1120, false, false},
		{"same-zh", "zh-Hans", "星图", "把分支合进 test，部署测试环境", 1120, false, true},
		{"same-dark", "zh-Hans", "星图", "把分支合进 test，部署测试环境", 1120, true, true},
		{"same-en", "en", "Starmap", "Merge branches into test and deploy the test environment", 760, false, true},
		{"same-ja", "ja", "スターマップ", "test へのマージとテスト環境へのデプロイ", 760, false, true},
		{"same-es", "es", "Starmap", "Fusionar ramas en test y desplegar el entorno de pruebas", 760, true, true},
		{"same-es-home", "es", "Starmap", "Fusionar ramas en test y desplegar el entorno de pruebas", 760, false, false},
	} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.d.Offer("a1", desk.Routine{Project: x.project, Text: x.work})
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), 900)
		b.tt.SetDark(x.dark)
		b.settle()
		if x.open {
			b.click(b.m.T.Same.Give)
			b.settle()
			if x.dark {
				b.d.Stranger = true
				b.click(b.m.T.Same.Yes)
				b.settle()
			}
		}
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
