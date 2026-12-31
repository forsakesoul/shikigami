package view

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// TestTalkShots writes pictures of the page of chats: SHOTS=dir go test -run TalkShots
func TestTalkShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range words.Tags {
		for _, x := range []struct {
			name string
			w, h float32
			dark bool
			spot string
			do   func(b *bench)
		}{
			{"all", 1080, 760, false, "", nil}, {"all-dark", 1080, 760, true, "", nil}, {"small", 860, 560, false, "", nil}, {"session", 1080, 760, false, "s5", nil}, {"chats-of", 1080, 760, false, "s1", nil},
			{"menu", 1080, 760, false, "", func(b *bench) {
				b.click(b.m.T.Talks.Who(b.m.chatOf("c2").Name, b.m.T.Talks.Careful+" · "+b.m.chatOf("c2").SessionName))
			}},
			{"later", 1080, 760, false, "", func(b *bench) {
				b.m.give(carried{do: desk.GiveChat, id: "c3", name: b.m.chatOf("c3").Name, app: desk.Lark, from: "s2"}, "s3")
			}},
			{"fate-quiet", 1080, 760, false, "", func(b *bench) { b.m.unrolled.Set("larkc5") }},
			{"fate-sent", 1080, 760, false, "", func(b *bench) { b.m.unrolled.Set("larkc4") }},
			{"fate-you", 1080, 760, true, "", func(b *bench) { b.m.unrolled.Set("wechatc6") }},
			{"past", 1080, 760, false, spotPast, nil},
		} {
			t.Run(lang+"/"+x.name, func(t *testing.T) {
				b := open(t, demo.Normal, pageChats)
				b.speak(lang)
				b.m.spot.Set(x.spot)
				b.tt = ui.NewTester(b.m.Main, x.w, x.h)
				b.tt.SetDark(x.dark)
				b.settle()
				if x.do != nil {
					x.do(b)
					b.settle()
				}
				shoot(t, filepath.Join(dir, "talks-"+x.name+"-"+lang+".png"), b.tt.Image())
			})
		}
	}
	for _, x := range []string{"list", "sheet"} {
		b := phone(t, demo.Normal, pageChats, "zh-Hans", Remote{})
		b.m.chatTab.Set(1)
		b.settle()
		if x == "sheet" {
			b.click(b.m.T.Talks.Who(b.m.chatOf("c4").Name, b.m.T.Talks.OnCall))
			b.tt.Advance(1e9)
		}
		shoot(t, filepath.Join(dir, "talks-phone-"+x+".png"), b.tt.Image())
	}
}
