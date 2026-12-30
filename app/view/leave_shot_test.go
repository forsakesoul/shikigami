package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// SHOTS=dir draws them, to look at.
func TestLeaveSeekShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, query, opens string
		from                     int
		dark                     bool
	}{
		{"soon-zh", "zh-Hans", "", "-", 1, false}, {"now-zh", "zh-Hans", "", "[休假中 · AI 代答]", 0, true}, {"soon-en", "en", "", "-", 1, false},
		{"soon-ja", "ja", "", "-", 1, false}, {"soon-es", "es", "", "-", 1, false},
		{"seek-zh", "zh-Hans", "沈", "", 1, false}, {"seek-none-zh", "zh-Hans", "没有这个人", "", 1, true}, {"seek-none-es", "es", "Nadie", "", 1, false},
	} {
		b := open(t, demo.Normal, pageDates)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		w := b.m.T.Leaves
		if x.opens != "" {
			b.d.Leave(&desk.Away{On: true, Days: w.Span(dayOf(ahead(x.from)), dayOf(ahead(4))), From: ahead(x.from), To: ahead(4), Mark: true, Opens: x.opens})
		}
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 860)
		b.tt.SetDark(x.dark)
		b.settle()
		if x.query != "" {
			b.m.absent.Set(&absent{})
			b.settle()
			b.click(w.Person)
			b.tt.Type(x.query)
			b.settleFor(500 * time.Millisecond)
		}
		b.tt.Advance(time.Second)
		f, err := os.Create(filepath.Join(dir, "leave-"+x.name+".png"))
		if err != nil {
			t.Fatal(err)
		}
		if err := png.Encode(f, b.tt.Image()); err != nil {
			t.Fatal(err)
		}
		_ = f.Close()
	}
}
