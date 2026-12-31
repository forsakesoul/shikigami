package view

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// down opens the app on a shikigami that does not answer, with what is found.
func down(t *testing.T, tag string, x desk.Checkup) *bench {
	b := &bench{T: t, d: demo.New(demo.Failed, tag), todo: make(chan func(), 64)}
	b.d.Delay = 0
	b.m = NewModel(b.d, words.For(tag), func(fn func()) { b.todo <- fn })
	b.m.AppVersion = "0.36.0"
	b.m.Checkup = func(_ context.Context, told func(desk.Checkup)) { told(x) }
	b.tt = ui.NewTester(b.m.Main, 1080, 760)
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	return b
}

func hung() desk.Checkup {
	return desk.Checkup{Was: "mute", Waited: 20 * time.Second, At: "wechat", Found: []desk.CheckedItem{
		{What: "program", Name: "0.92.0", State: "ok"}, {What: "update", State: "idle"}, {What: "app", Name: "dingtalk", State: "ready"},
		{What: "ai", Name: "Claude Code", State: "ready"}, {What: "app", Name: "wechat", State: "mute"}}}
}

func unknown() desk.Checkup {
	x := hung()
	x.At, x.Found = "", x.Found[:4]
	return x
}

func TestStuck(t *testing.T) {
	b := down(t, "zh-Hans", hung())
	w := b.m.T.Stuck
	b.has(w.Mute(20), w.At("微信")+w.CanSkip("微信"), w.States["mute"], w.Private, b.m.T.Apps.See)
	was, copied := clip, ""
	clip = func(s string) { copied = s }
	defer func() { clip = was }()
	b.click(w.Copy)
	b.settle()
	for _, x := range []string{"0.36.0", "0.92.0", w.Mute(20), w.At("微信"), "- 钉钉：" + w.States["ready"], "- 微信：" + w.States["mute"]} {
		if !strings.Contains(copied, x) {
			t.Errorf("%q is not in the report:\n%s", x, copied)
		}
	}
	if strings.Index(copied, "- 微信") > strings.Index(copied, "- "+w.Program) {
		t.Error("what does not answer is not on top")
	}
	b.click(w.Skip("微信"))
	b.settle()
	if b.tt.HasText(w.Looked) || b.m.phase.Peek() != ready {
		t.Error("does not go on without it")
	}
}

// Where the reason is not known the page says that, and blames nobody.
func TestStuckUnknown(t *testing.T) {
	b := down(t, "zh-Hans", unknown())
	w := b.m.T.Stuck
	b.has(w.Unknown, w.Retry)
	if b.tt.HasText(w.Skip("微信")) {
		t.Error("offers to skip what is not known to be the reason")
	}
	x := hung()
	x.At = ""
	b = down(t, "zh-Hans", x)
	b.has(w.Unknown+w.Maybe("微信"), w.Skip("微信"))
	x.At, x.Found[1].State = "wechat", "running"
	b = down(t, "zh-Hans", x)
	b.has(w.Updating)
	if b.tt.HasText(w.Skip("微信")) {
		t.Error("an update ends by itself")
	}
}

func TestStuckInEveryLanguage(t *testing.T) {
	for _, tag := range words.Tags {
		b := down(t, tag, hung())
		w := b.m.T.Stuck
		b.has(w.Mute(20), w.Looked, w.Private)
		if x := b.foreign(tag); tag != "zh-Hans" && len(x) > 0 {
			t.Errorf("%s: in Chinese: %q", tag, x)
		}
		for k := range words.For("en").Stuck.States {
			if w.States[k] == "" {
				t.Errorf("%s: nothing for %s", tag, k)
			}
		}
	}
}

func TestSkippedAppInSettings(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.alter(func(x *desk.Snapshot) {
		x.Apps = append([]desk.Connection{}, x.Apps...)
		for i := range x.Apps {
			if x.Apps[i].App == desk.WeChat {
				x.Apps[i] = desk.Connection{App: desk.WeChat, State: "skipped"}
			}
		}
	})
	b.has(b.m.T.Stuck.Skipped, b.m.T.Stuck.Unskip)
}

func TestStuckShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	maybe := hung()
	maybe.At = ""
	for name, x := range map[string]struct {
		tag  string
		c    desk.Checkup
		dark bool
	}{"stuck-zh": {"zh-Hans", hung(), false}, "stuck-unknown": {"zh-Hans", unknown(), false}, "stuck-maybe": {"zh-Hans", maybe, true}, "stuck-es": {"es", hung(), false}} {
		b := down(t, x.tag, x.c)
		b.tt.SetDark(x.dark)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+name+".png", b.tt.Image())
	}
}
