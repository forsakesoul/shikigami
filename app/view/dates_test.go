package view

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// It is off at first, and says what it reads before it is turned on.
func TestDatesAskFirst(t *testing.T) {
	b := open(t, demo.Empty, pageDates)
	b.has("从消息里认出日程")
	b.click("从消息里认出日程")
	q := b.m.question.Peek()
	if q == nil || q.Action.Do != desk.DatesOn || b.m.dates().On {
		t.Fatalf("not asked first: %+v", q)
	}
	b.has("Lark\nme@example.com")
	b.click("打开")
	if !b.m.dates().On {
		t.Fatal("still off")
	}
}

// Nothing is asked: what is kept and what was called off can be taken back.
func TestDates(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.tt = ui.NewTester(b.m.Main, 1080, 2600)
	b.settle()
	b.has("新版首页评审", "聊预算", "看场地", "对方取消了，已去掉", "小周休假")
	// A leave shows its first and last day, and no words of theirs.
	if l := b.m.dates().Made[3]; !strings.Contains(b.m.when(l.When), " – ") || b.tt.HasText("“”") {
		t.Errorf("%q", b.m.when(l.When))
	}
	if b.tt.HasText("从消息里认出日程") {
		t.Error("the settings take room while all is well")
	}
	b.click("日程 · 设置")
	b.has("正在看：Lark、Mail。要加后来连上的，关掉再打开一次")
	b.click("日程 · 设置")
	b.click("撤销 新版首页评审")
	b.click("恢复 看场地")
	if d := b.m.dates(); len(d.Gone) != 0 || len(d.Made) != 4 || d.Made[3].Title != "看场地" {
		t.Fatalf("%+v", d)
	}
	b.click("日程 · 设置")
	b.click("从消息里认出日程")
	if b.m.dates().On {
		t.Fatal("still on")
	}
}

func TestDatesWords(t *testing.T) {
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		w := words.For(lang).Dates
		for _, why := range []string{"quota", "signin", "key", "net", "old", "start", "unread", "failed", "model"} {
			if w.Because(why) == "" {
				t.Errorf("%s has no words for %s", lang, why)
			}
		}
	}
}

// An older service knows no dates: nothing is offered.
func TestNoDates(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	x := b.m.snap.Peek()
	x.Dates, x.Absent, x.Follow = nil, nil, nil
	b.m.snap.Set(x)
	b.settle()
	b.m.Visit(pageHome)
	b.settle()
	if b.tt.HasText("日程") {
		t.Error("a page with nothing behind it")
	}
}

// The app offers to write them, and where there was a no it leads to the settings.
func TestDatesAllow(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.click("日程 · 设置")
	if b.tt.HasText("写进日历和提醒事项") {
		t.Fatal("offered where nothing writes")
	}
	asked := 0
	b.m.AskCalendar = func() { asked++ }
	b.m.Calendar.Set("unasked")
	b.settle()
	if b.tt.HasText("写进日历和提醒事项") {
		t.Fatal("asked for what goes to Lark")
	}
	b.click("macOS 日历")
	b.settle()
	b.click("允许")
	b.m.Calendar.Set("denied")
	b.settle()
	b.click("打开系统设置")
	b.m.Calendar.Set("granted")
	b.settle()
	if asked != 2 || b.tt.HasText("写进日历和提醒事项") {
		t.Fatalf("asked %d times, %q", asked, b.tt.Texts())
	}
}

// Where it goes can be changed, an overlap is said until the user has seen it, and what stops it is named.
func TestDatesPlace(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.click("日程 · 设置")
	b.has("飞书日历", "重叠 30 分钟", "你来挪")
	b.click("知道了 新版首页评审")
	if b.tt.HasText("撞期") {
		t.Error("still there")
	}
	b.click("macOS 日历")
	if b.m.dates().Place != "mac" {
		t.Error(b.m.dates().Place)
	}
	open(t, demo.Offline, pageDates).has("飞书登录过期了")
	if x := open(t, demo.NoLark, pageDates); x.tt.HasText("写到哪里") {
		t.Error("a choice without Lark")
	}
	for _, lang := range words.Tags {
		w := words.For(lang).Dates
		for _, why := range []string{"signin", "scope", "failed", "gone"} {
			if w.Stuck[why] == "" {
				t.Errorf("%s has no words for %s", lang, why)
			}
		}
	}
}

func TestDatesShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		scene      demo.Scene
		dark       bool
	}{{"dates-zh", "zh-Hans", demo.Normal, false}, {"dates-dark", "zh-Hans", demo.Normal, true}, {"dates-en", "en", demo.Normal, false}, {"dates-en-dark", "en", demo.Normal, true}, {"dates-es", "es", demo.Normal, false}, {"dates-ja", "ja", demo.Offline, false}, {"dates-off", "en", demo.Empty, false}} {
		b := open(t, x.scene, pageDates)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 860)
		b.tt.SetDark(x.dark)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, x.name+".png"), b.tt.Image())
	}
}
