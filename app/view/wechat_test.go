package view

import (
	"image/png"
	"os"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// It is told on the overview in every language, and gone for good with a click.
func TestWeChatNews(t *testing.T) {
	was, opened := openLink, ""
	openLink = func(url string) { opened = url }
	defer func() { openLink = was }()
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageHome)
		b.speak(tag)
		w := b.m.T.WxNews
		if b.tt.HasText(w.Title) {
			t.Error(tag, "tells it to those who know")
		}
		b.alter(func(x *desk.Snapshot) { x.WeChatNews = true })
		b.settle()
		b.has(w.Title, w.Text)
		b.click(w.Look)
		if opened != weChatReport || !b.tt.HasText(w.Title) {
			t.Errorf("%s: opened %q", tag, opened)
		}
		b.click(w.OK)
		if b.tt.HasText(w.Title) {
			t.Error(tag, "is still there")
		}
	}
}

func TestWeChatNewsShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		w          float32
		dark       bool
	}{{"wechat-news", "zh-Hans", 1080, false}, {"wechat-news-dark", "en", 1080, true}, {"wechat-news-ja", "ja", 860, false}, {"wechat-news-es", "es", 860, false}} {
		b := open(t, demo.Normal, pageHome)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, x.w, 620)
		b.tt.SetDark(x.dark)
		b.settle()
		b.alter(func(s *desk.Snapshot) { s.WeChatNews = true })
		b.settle()
		b.has(b.m.T.WxNews.Title)
		f, err := os.Create(dir + "/" + x.name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
