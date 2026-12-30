package view

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestDaily(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	for _, x := range []string{"办完的", "还没完", "你定的", "你自己的项目", "生活", "八月流水少的 3 笔查清了", "等你", "等 供应商对接", "你说「蓝色」"} {
		if !strings.Contains(strings.Join(b.tt.Texts(), "\n"), x) {
			t.Errorf("no %s: %q", x, b.tt.Texts())
		}
	}
	b.click("八月流水少的 3 笔查清了")
	if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, "会话「对账脚本」办的 · 替你发了 6 条") || !strings.Contains(s, "打开飞书") {
		t.Errorf("not unfolded: %q", s)
	}
	b.click("八月流水少的 3 笔查清了")
	if b.tt.HasText("打开飞书") {
		t.Error("not folded again")
	}
}

// What sessions did on their own is one line for each, and how to undo it shows
// once that is unfolded. A notification opens the day it is about.
func TestDailySteps(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	k, w := b.m.day.Peek().Steps, b.m.T.Daily
	b.has(w.Steps, k[0].Name, w.StepsN(2))
	if b.tt.HasText(k[0].Undo) {
		t.Error("unfolded from the start")
	}
	b.click(w.StepsN(2))
	b.has(b.m.T.Away.Undo+": "+k[0].Undo, b.m.T.Away.Undo+": "+k[1].Undo)
	b.m.Go(pageHome)
	b.settle()
	b.m.Day(b.m.day.Peek().Today)
	b.m.Go(pageDaily)
	b.settle()
	if x := b.m.day.Peek(); x.Day != x.Today || !x.Read {
		t.Errorf("%s: %v", x.Day, x.Read)
	}
}

// A day is opened from the calendar, and a push of the state changes nothing.
func TestDailyBefore(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	x := b.m.day.Peek()
	for day, n := range x.Days {
		if n == 7 {
			b.m.readDay(day)
			b.settle()
			b.m.load()
			b.settle()
			if got := b.m.day.Peek(); got.Day != day || len(got.Matters) != 7 {
				t.Errorf("%s: %+v", day, got)
			}
			return
		}
	}
	t.Fatal("no such day")
}

func TestDailyAsText(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	s := b.m.asText(b.m.day.Peek().Daily)
	if !strings.Contains(s, "林知夏 · 八月流水少的 3 笔查清了") || strings.Contains(s, "爬山") || strings.Contains(s, "小满") {
		t.Error(s)
	}
}

type memoryDays map[string]desk.Daily

func (k memoryDays) Load(day string) (desk.Daily, bool) {
	if day == "" {
		for d := range k {
			day = max(day, d)
		}
	}
	x, ok := k[day]
	return x, ok
}
func (k memoryDays) Save(x desk.Daily) { k[x.Day] = x }
func (k memoryDays) Clear()            { clear(k) }

// What ended later says so and since when, the user can say it as well, and take
// it back. The same on a phone.
func TestDailyEnds(t *testing.T) {
	for _, far := range []bool{false, true} {
		b := (*bench)(nil)
		if far {
			r := Remote{Forget: func() error { return nil }, Changed: func() {}, Mac: func() string { return "Studio" }}
			b = phone(t, demo.Normal, pageHome, "zh-Hans", r)
			b.tt = ui.NewTester(func() { b.m.Phone(r) }, 390, 2600) // all of it, without scrolling
			b.settle()
			b.click("日报")
		} else {
			b = open(t, demo.Normal, pageDaily)
		}
		w := b.m.T.Daily
		text := func() string { return strings.Join(b.tt.Texts(), "\n") }
		find := func(title string) desk.Handled {
			for _, k := range b.m.day.Peek().Matters {
				if k.Title == title {
					return k
				}
			}
			t.Fatal("no " + title)
			return desk.Handled{}
		}
		if k := find("图片压缩选型"); k.Ended.IsZero() || !strings.Contains(text(), b.m.endedOn(k.Fate)) {
			t.Errorf("does not say when it ended: %q", text())
		}
		b.click(w.Finish + " 第 3 笔流水的单号")
		if k := find("第 3 笔流水的单号"); k.State != "done" || k.EndedBy != "user" || strings.Contains(text(), "等 供应商对接") {
			t.Fatalf("still open: %+v %q", k, text())
		}
		b.click("第 3 笔流水的单号")
		if !strings.Contains(text(), w.Basis("你标的")) {
			t.Errorf("does not say why: %q", text())
		}
		b.click(w.NotYet)
		if k := find("第 3 笔流水的单号"); k.State == "done" || !strings.Contains(text(), "等 供应商对接") {
			t.Errorf("not taken back: %+v", k)
		}
	}
}

// What nobody has heard of for days says that, and not that it waits.
func TestDailyQuiet(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	for day, n := range b.m.day.Peek().Days {
		if n == 6 {
			b.m.readDay(day)
			b.settle()
		}
	}
	if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, b.m.T.Daily.NoNews) || strings.Contains(s, "等 供应商对接") {
		t.Errorf("%q", s)
	}
	if s := b.m.asText(b.m.day.Peek().Daily); !strings.Contains(s, b.m.T.Daily.NoNews) {
		t.Error(s)
	}
}

// Without the Mac the phone shows what it looked at, and says so.
func TestDailyWithoutTheMac(t *testing.T) {
	b := phone(t, demo.Normal, pageHome, "zh-Hans", Remote{Forget: func() error { return nil }, Changed: func() {}})
	kept := memoryDays{}
	b.m.Kept = kept
	b.click("日报")
	if len(kept) != 1 || b.tt.HasText("打开飞书") {
		t.Fatalf("kept %d", len(kept))
	}
	b.d.Show(demo.Failed)
	b.m.day.Set(dayView{}) // started anew
	b.settle()
	if x := b.m.day.Peek(); !x.Old || !b.tt.HasText("八月流水少的 3 笔查清了") || !b.tt.HasText(b.m.T.Daily.Old) {
		t.Fatalf("%q", b.tt.Texts())
	}
	b.m.readDay("2020-01-01")
	b.settle()
	if !b.tt.HasText(b.m.T.Daily.NotKept) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.click("总览")
	if !b.tt.HasText(b.m.T.Failures[desk.Far].Title) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.m.unpair()
	if len(kept) != 0 {
		t.Error("kept after unpairing")
	}
}

func TestDemoDays(t *testing.T) {
	for _, tag := range []string{"zh-Hans", "en", "ja", "es"} {
		d := demo.New(demo.Normal, tag)
		d.Delay = 0
		d.Now = func() time.Time { return time.Date(2026, 12, 29, 2, 0, 0, 0, time.Local) }
		x, err := d.Daily(context.Background(), "")
		if err != nil || x.Today != "2026-12-28" || x.Day != "2026-12-27" || len(x.Matters) != 10 {
			t.Errorf("%s: %v %+v", tag, err, x)
		}
		for day, n := range x.Days {
			if y, _ := d.Daily(context.Background(), day); y.Day != day || len(y.Matters) != n {
				t.Errorf("%s: %d of %d", day, len(y.Matters), n)
			}
		}
	}
}
