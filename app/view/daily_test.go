package view

import (
	"context"
	"strings"
	"testing"
	"time"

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
