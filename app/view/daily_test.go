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
	b.has("等你的", "星图 v1.8.2 发到生产", "starmap", "ledger", "tide-app", "你定的", "会话自己做的", "生活")
	if b.tt.HasText("八月流水少的 3 笔查清了") || b.tt.HasText("你说「蓝色」") {
		t.Error("unfolded from the start")
	}
	b.click("ledger")
	b.has("八月流水少的 3 笔查清了", "等 供应商对接")
	b.click("你定的")
	b.has("你说「蓝色」 · 11:30 · 登录页改造")
	b.click("八月流水少的 3 笔查清了")
	if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, "会话「对账脚本」办的 · 替你发了 6 条") || !strings.Contains(s, "打开飞书") {
		t.Errorf("not unfolded: %q", s)
	}
	b.click("八月流水少的 3 笔查清了")
	if b.tt.HasText("打开飞书") {
		t.Error("not folded again")
	}
}

// What sessions did on their own is one line, and how to undo it shows
// once that is unfolded. A notification opens the day it is about.
func TestDailySteps(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	k, w := b.m.day.Peek().Steps, b.m.T.Daily
	b.has(w.Steps, w.StepsSub)
	if b.tt.HasText(k[0].Undo) {
		t.Error("unfolded from the start")
	}
	b.click(w.Steps)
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

// The user has the day by project, person or group, and it stays that way. Each
// of them has a report of its own, with the days it has something on.
func TestDailyBy(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	w := b.m.T.Daily
	b.click(w.Splits[1])
	b.has("林知夏", "顾北辰", w.Rest[1])
	if b.tt.HasText("ledger") {
		t.Error("still by project")
	}
	b.m.day.Set(dayView{})
	b.m.readDay("")
	b.settle()
	if x := b.m.day.Peek(); x.Split != "person" {
		t.Errorf("by %q again", x.Split)
	}
	b.click("顾北辰")
	b.click(w.ReportOf("顾北辰"))
	x := b.m.day.Peek()
	if len(x.Matters) != 2 || len(x.Days) != 5 || x.Kind != "person" {
		t.Fatalf("%d matters, days %v", len(x.Matters), x.Days)
	}
	b.has(w.OnlyDays, w.Done)
	b.click(w.Before)
	if y := b.m.day.Peek(); y.Day >= x.Day || y.Of != x.Of || len(y.Matters) == 0 {
		t.Errorf("before %s: %s %+v", x.Day, y.Day, y.Of)
	}
	b.click(b.m.T.Tools.Back)
	b.has(w.Work)
	b.m.Go(pageDaily)
	if b.m.day.Peek().Of.Key != "" {
		t.Error("the page opens with what was looked at last")
	}
}

func TestBunches(t *testing.T) {
	var all []desk.Handled
	add := func(project string, k desk.Handled) { k.Project = project; all = append(all, k) }
	for range 3 {
		add("many", desk.Handled{State: "done", Chat: "a", Person: "p", Name: "Ann", Sent: 5})
	}
	add("waits", desk.Handled{State: "waits", Waits: "me", Person: "p", Room: "g", Where: "Team", Chat: "g", Sent: 2})
	add("", desk.Handled{State: "open"})
	list, rest := bunches(all, "project")
	if len(list) != 2 || list[0].Name != "waits" || list[0].mine != 1 || list[1].done != 3 || rest.open != 1 {
		t.Errorf("%+v %+v", list, rest)
	}
	// A chat counts once, and what went to a group is not said to have gone to the person.
	if list, _ = bunches(all, "person"); len(list) != 1 || list[0].Name != "Ann" || list[0].sent != 5 || len(list[0].list) != 4 {
		t.Errorf("%+v", list)
	}
	if list, rest = bunches(all, "group"); len(list) != 1 || list[0].Name != "Team" || list[0].sent != 2 || len(rest.list) != 4 {
		t.Errorf("%+v", list)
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
		b.click("ledger")
		b.click("tide-app")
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
	b.click("ledger")
	if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, b.m.T.Daily.NoNews) || strings.Contains(s, "等 供应商对接") {
		t.Errorf("%q", s)
	}
	if s := b.m.asText(b.m.day.Peek().Daily); !strings.Contains(s, b.m.T.Daily.NoNews) {
		t.Error(s)
	}
}

// Without the Mac the phone shows what it looked at, and says so.
func TestDailyWithoutTheMac(t *testing.T) {
	r := Remote{Forget: func() error { return nil }, Changed: func() {}}
	b := phone(t, demo.Normal, pageHome, "zh-Hans", r)
	b.tt = ui.NewTester(func() { b.m.Phone(r) }, 390, 1400) // the projects are further down than the window of a phone
	kept := memoryDays{}
	b.m.Kept = kept
	b.click("日报")
	if len(kept) != 1 || b.tt.HasText("打开飞书") {
		t.Fatalf("kept %d", len(kept))
	}
	b.d.Show(demo.Failed)
	b.m.day.Set(dayView{}) // started anew
	b.settle()
	b.click("ledger")
	if b.tt.HasText(b.m.T.Daily.ReportOf("ledger")) { // the phone kept whole days only
		t.Error("offers what it cannot show")
	}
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
		x, err := d.Daily(context.Background(), desk.DailyAsk{})
		if err != nil || x.Today != "2026-12-28" || x.Day != "2026-12-27" || len(x.Matters) != 10 {
			t.Errorf("%s: %v %+v", tag, err, x)
		}
		for day, n := range x.Days {
			if y, _ := d.Daily(context.Background(), desk.DailyAsk{Day: day}); y.Day != day || len(y.Matters) != n {
				t.Errorf("%s: %d of %d", day, len(y.Matters), n)
			}
		}
	}
}
