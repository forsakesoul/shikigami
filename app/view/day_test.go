package view

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestDayShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for name, do := range map[string]func(*bench){
		"day-today": func(*bench) {},
		"day-next":  func(b *bench) { b.click(b.m.T.Agenda.On) },
		"day-open": func(b *bench) {
			b.click(b.m.T.Agenda.On)
			b.click("09:30 问对账联调：这周的进度发了没")
		},
	} {
		b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{})
		b.tt = ui.NewTester(func() { b.m.Phone(Remote{}) }, 390, 2000)
		b.settle()
		do(b)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, name+".png"), b.tt.Image())
	}
}
