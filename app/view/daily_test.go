package view

import (
	"context"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestDaily(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	// All of it is there to read, each once and with one word on how it stands.
	missing := "八月流水少的 3 笔查清了：2 笔是漏推，已经补上，1 笔要供应商给单号"
	b.has("等你的", "星图 v1.8.2 发到生产", "starmap", "ledger", "tide-app", "你定的", "会话自己做的", "生活", missing, "等 供应商对接", "导出接口每页从 200 条改成 50 条，大表不再超时，已上测试")
	if b.tt.HasText("你说「蓝色」") {
		t.Error("unfolded from the start")
	}
	b.click("你定的")
	b.has("你说「蓝色」 · 11:30 · 登录页改造")
	b.click(missing)
	if s := strings.Join(b.tt.Texts(), "\n"); !strings.Contains(s, "会话「对账脚本」办的 · 替你发了 6 条") || !strings.Contains(s, "打开飞书") {
		t.Errorf("not unfolded: %q", s)
	}
	b.click(missing)
	if b.tt.HasText("打开飞书") {
		t.Error("not folded again")
	}
}

// What the user never answered is told apart from what they decided.
func TestDailyLapsed(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	k, w := b.m.day.Peek().Lapsed, b.m.T.Daily
	b.has(w.Lapsed, w.LapsedSub)
	b.click(w.Lapsed)
	b.has(k[0].Text)
	if dir := os.Getenv("SHOTS"); dir != "" {
		shoot(t, dir+"/lapsed.png", b.tt.Image())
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
	x := b.m.day.Peek()
	s := b.m.asText(x)
	if !strings.Contains(s, "\nledger\n1. 八月流水少的 3 笔查清了") || strings.Contains(s, "北门") || strings.Contains(s, "小满") {
		t.Error(s)
	}
	// It is for others to read, so what is about a hole stays here.
	x.Matters = slices.Clone(x.Matters)
	x.Matters[0].Guarded = true
	if y := b.m.asText(x); strings.Contains(y, x.Matters[0].Outcome) || !b.tt.HasText(b.m.sentence(x.Matters[0])) {
		t.Error(y)
	}
}

// Seven days are one text with each matter once, and what each day said of it
// is where it is from. A day is a click away again.
func TestDailyWeek(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	w := b.m.T.Daily
	b.click(w.Spans[1])
	x := b.m.day.Peek()
	if x.Span != "week" || !x.Recent || x.To != x.Today || len(x.Matters) == 0 {
		t.Fatalf("%+v", x)
	}
	seen := map[string]bool{}
	for _, k := range x.Matters {
		if seen[k.Title] {
			t.Error("twice: " + k.Title)
		}
		seen[k.Title] = true
	}
	i := slices.IndexFunc(x.Matters, func(k desk.Handled) bool { return len(k.Told) > 1 && !k.Life && !waitsMe(k) })
	if i < 0 {
		t.Fatal("nothing over several days")
	}
	b.click(b.m.sentence(x.Matters[i]))
	b.has(words.DateOf("zh-Hans", dateOf(x.Matters[i].Told[0].Day)) + "  " + x.Matters[i].Told[0].Text)
	if s := b.m.asText(x); !strings.Contains(strings.SplitN(s, "\n", 2)[0], w.WeekTitle) {
		t.Error(s)
	}
	b.m.readWeek("2020-01-06")
	b.settle()
	b.has(w.QuietWeek)
	b.click(w.Spans[0])
	if x := b.m.day.Peek(); x.Span != "" || x.Recent {
		t.Errorf("%+v", x)
	}
}

// One status and no more, the one that counts by now.
func TestSentence(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	w := b.m.T.Daily
	ended := desk.Fate{Ended: time.Date(2026, 12, 28, 9, 0, 0, 0, time.Local)}
	for _, c := range []struct {
		k          desk.Handled
		text, left string
	}{
		{desk.Handled{Whole: true, Outcome: "导出快了一倍。", Stage: "live", State: "done"}, "导出快了一倍，已上线", ""},
		{desk.Handled{Whole: true, Outcome: "导出已上线，真实回调还没验证", Stage: "live", State: "open"}, "导出已上线，真实回调还没验证", ""},
		{desk.Handled{Whole: true, Outcome: "导出改好了", Stage: "branch", State: "waits", Waits: "me"}, "导出改好了", w.WaitsYou},
		{desk.Handled{Whole: true, Outcome: "导出改好了", Stage: "branch", State: "done", Fate: ended}, "导出改好了", b.m.endedOn(ended)},
		{desk.Handled{Whole: true, Outcome: "导出改了一半", State: "open"}, "导出改了一半", w.Going},
		{desk.Handled{Title: "导出", Outcome: "改好了", State: "done"}, "导出 · 改好了", ""},
	} {
		if text, left := b.m.sentence(c.k), b.m.left(c.k); text != c.text || left != c.left {
			t.Errorf("%q %q", text, left)
		}
	}
}

// The user has the day by project, person or group, and it stays that way. Each
// of them has a report of its own, with the days it has something on.
func TestDailyBy(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	w := b.m.T.Daily
	b.click(w.Splits[1])
	b.has("林知夏", "顾北辰", w.Rest[1])
	if b.tt.Click(w.ReportOf("ledger")) == nil {
		t.Error("still by project")
	}
	b.m.day.Set(dayView{})
	b.m.readDay("")
	b.settle()
	if x := b.m.day.Peek(); x.Split != "person" {
		t.Errorf("by %q again", x.Split)
	}
	b.click(w.ReportOf("顾北辰"))
	x := b.m.day.Peek()
	if len(x.Matters) != 2 || len(x.Days) != 5 || x.Kind != "person" {
		t.Fatalf("%d matters, days %v", len(x.Matters), x.Days)
	}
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

func TestBlocks(t *testing.T) {
	var all []desk.Handled
	add := func(n int, k desk.Handled) {
		for range n {
			all = append(all, k)
		}
	}
	add(1, desk.Handled{Project: "small", Topic: "x"})
	add(1, desk.Handled{Project: "big-dir", Topic: "one"})
	add(2, desk.Handled{Project: "big-dir", Topic: "two"})
	add(3, desk.Handled{Project: "big-dir", Topic: "three", Person: "p", Name: "Ann"})
	add(2, desk.Handled{Topic: "Trip"})
	add(1, desk.Handled{Topic: "alone", Room: "g", Where: "Team"})
	list := blocks(all, "project", "Other", map[string]string{"big-dir": "Big"})
	var got []string
	for _, b := range list {
		for _, p := range b.parts {
			got = append(got, fmt.Sprintf("%s/%s %d", b.Name, p.topic, len(p.list)))
		}
	}
	// The largest first, a heading takes two, and what is left comes last.
	if s := strings.Join(got, ", "); s != "Big/three 3, Big/two 2, Big/Other 1, Trip/ 2, small/ 1, Other/ 1" {
		t.Error(s)
	}
	if list = blocks(all, "person", "Other", nil); len(list) != 2 || list[0].Name != "Ann" || list[0].n != 3 || list[1].n != 7 {
		t.Errorf("%+v", list)
	}
	if list = blocks(all, "group", "Other", nil); len(list) != 2 || list[0].Name != "Team" {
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
		number := find("第 3 笔流水的单号").Outcome
		b.click(number)
		b.click(w.Finish)
		if k := find("第 3 笔流水的单号"); k.State != "done" || k.EndedBy != "user" || strings.Contains(text(), "等 供应商对接") {
			t.Fatalf("still open: %+v %q", k, text())
		}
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
	if s := b.m.asText(b.m.day.Peek()); !strings.Contains(s, b.m.T.Daily.NoNews) {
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
	if b.tt.Click(b.m.T.Daily.ReportOf("ledger")) == nil { // the phone kept whole days only
		t.Error("offers what it cannot show")
	}
	if x := b.m.day.Peek(); !x.Old || !b.tt.HasText("月报的截止时间推到周三") || !b.tt.HasText(b.m.T.Daily.Old) {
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
