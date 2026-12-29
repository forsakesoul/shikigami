package view

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func lookingBack(t *testing.T) *bench {
	b := open(t, demo.Normal, pageHome)
	b.d.Now = func() time.Time { return time.Date(2026, 12, 29, 9, 0, 0, 0, time.Local) }
	b.m.Go(pageDaily)
	b.settle()
	b.click("2026 年终总结")
	b.tt.Advance(2 * time.Second)
	return b
}

func TestYear(t *testing.T) {
	b := lookingBack(t)
	for i, x := range []string{"从 12月22日数到 12月29日", "件，和 23 个人", "你和林知夏一起办了 21 件事", "这天办了 16 件", "12月25日，式神还在替你回消息", "只来问了你 46 次", "从 7月17日数起", "开得最多的是 starmap", "图片里没有别人的名字"} {
		if i > 0 {
			b.click("下一页")
			b.tt.Advance(2 * time.Second)
		}
		if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, x) {
			t.Errorf("page %d without %s: %q", i, x, b.tt.Texts())
		}
	}
	for _, n := range []string{"87", "23", "1,204", "318", "12.24", "02:47"} {
		if !b.tt.HasExactText(n) {
			t.Errorf("no %s: %q", n, b.tt.Texts())
		}
	}
	if s := b.m.T.Year.Covers("a", "b", ""); strings.Contains(s, "会话") {
		t.Error(s)
	}
	for _, name := range []string{"林知夏", "顾北辰", "starmap"} {
		if b.tt.HasText(name) {
			t.Errorf("%s is on what gets shared", name)
		}
	}
	if u := b.tt.Untracked(); len(u) > 0 {
		t.Errorf("read once and never again: %v", u)
	}
	b.tt.Key(0, ui.KeyLeft)
	b.settle()
	if !b.tt.HasText("一起做过的项目") {
		t.Errorf("%q", b.tt.Texts())
	}
	b.tt.MoveTo(ui.Point{X: 5, Y: 5}) // or it closes the tooltip first
	b.settle()
	b.tt.Key(0, ui.KeyEscape)
	b.settle()
	if !b.tt.HasText("式神日报") || b.tt.HasText("一起做过的项目") {
		t.Errorf("not closed: %q", b.tt.Texts())
	}
}

// Another page closes it.
func TestYearLeft(t *testing.T) {
	b := lookingBack(t)
	b.m.Go(pageChats)
	b.m.Go(pageDaily)
	b.settle()
	if b.m.yearOn.Peek() != 0 {
		t.Error("still open")
	}
}

func TestYearOnPhone(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{Forget: func() error { return nil }, Changed: func() {}})
	b.d.Now = func() time.Time { return time.Date(2027, 1, 3, 9, 0, 0, 0, time.Local) }
	b.click("日报")
	b.click("2026 年终总结")
	if !b.tt.HasText("从 12月22日数到 12月31日") {
		t.Errorf("%q", b.tt.Texts())
	}
}

func TestCut(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 200, 100))
	img.Set(40, 20, color.RGBA{R: 255, A: 255})
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	path, err := cut(b.Bytes(), ui.Rect{X: 20, Y: 10, W: 50, H: 30}, 100, "shikigami-test.png")
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(path)
	raw, _ := os.ReadFile(path)
	got, err := png.Decode(bytes.NewReader(raw))
	if err != nil || got.Bounds().Dx() != 100 || got.Bounds().Dy() != 60 {
		t.Fatalf("%v %v", err, got.Bounds())
	}
	if r, _, _, _ := got.At(0, 0).RGBA(); r != 0xffff {
		t.Error("not the part it should be")
	}
	if _, err := cut(b.Bytes(), ui.Rect{X: 500, Y: 0, W: 5, H: 5}, 100, "shikigami-test.png"); err == nil {
		t.Error("nothing was cut")
	}
}
