package view

import (
	"image/png"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// A session shows what it does, on the graph, in the list and on its card.
func TestWhatSessionsDo(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("会话图")
	b.has("星图发布", "v1.8.2 在测试环境跑通了，等你同意发生产", "3 天前 · 分页接口写好了")
	if b.tt.HasText("starmap-4c") {
		t.Error("a number shows without being asked for")
	}
	b.click("星图发布")
	b.has("最后活动：3 分钟前")
	b.click("列表")
	b.has("v1.8.2 在测试环境跑通了，等你同意发生产")
}

func TestAboutWorker(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	w := &webbing{Model: b.m}
	now := b.m.now.Peek()
	got := ui.Untrack(func() string {
		return w.aboutWorker(desk.Worker{Name: "星图发布", Project: "starmap", Open: true, Busy: true, Code: "starmap-4c", Doing: strings.Repeat("长", 500), Last: now.Add(-3 * time.Minute)})
	})
	lines := strings.Split(got, "\n")
	if len(lines) != 4 || lines[0] != "星图发布" || !strings.HasPrefix(lines[1], "starmap · ") || !strings.HasSuffix(lines[2], "…") || !strings.HasSuffix(lines[3], " · starmap-4c") {
		t.Errorf("%q", got)
	}
	// An older service says no more than the name.
	if got := ui.Untrack(func() string { return w.aboutWorker(desk.Worker{Name: "ledger-a9"}) }); strings.Count(got, "\n") != 1 {
		t.Errorf("%q", got)
	}
}

// What a session does is no reason to draw the graph anew.
func TestWorkersKey(t *testing.T) {
	a := []desk.Worker{{ID: "s1", Name: "a", Doing: "x"}}
	was := workersKey(a)
	a[0].Doing, a[0].Last = "y", time.Now()
	if workersKey(a) != was {
		t.Error("drawn anew")
	}
	a[0].Name = "b"
	if workersKey(a) == was {
		t.Error("keeps an old name")
	}
}

func TestShotDoing(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("only for pictures")
	}
	for _, x := range []struct {
		name        string
		dark, list  bool
		width, high float32
	}{{"doing-light", false, false, 1320, 800}, {"doing-dark", true, false, 1320, 800}, {"doing-narrow", false, false, 760, 700}, {"doing-list", false, true, 1320, 700}, {"doing-list-narrow", true, true, 760, 700}} {
		b := open(t, demo.Normal, pagePeople)
		b.tt = ui.NewTester(b.m.Main, x.width, x.high)
		b.tt.SetDark(x.dark)
		b.settle()
		b.click("会话图")
		if x.list {
			b.click("列表")
		}
		f, err := os.Create(dir + "/" + x.name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 800)
	b.settle()
	b.click("会话图")
	if err := b.tt.Hover("对账脚本"); err != nil {
		t.Fatal(err)
	}
	b.tt.Advance(2 * time.Second)
	f, err := os.Create(dir + "/doing-hover.png")
	if err != nil {
		t.Fatal(err)
	}
	_ = png.Encode(f, b.tt.Image())
	_ = f.Close()
}
