package view

import (
	"testing"

	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// It is off at first, and says what it reads before it is turned on.
func TestDatesAskFirst(t *testing.T) {
	b := open(t, demo.Empty, pageHome)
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
	b := open(t, demo.Normal, pageHome)
	b.has("新版首页评审", "聊预算", "看场地", "对方取消了，已去掉")
	b.click("撤销 新版首页评审")
	b.click("恢复 看场地")
	if d := b.m.dates(); len(d.Gone) != 0 || len(d.Made) != 3 || d.Made[2].Title != "看场地" {
		t.Fatalf("%+v", d)
	}
	// On, its switch is in the settings only.
	b.m.Go(pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400)
	b.settle()
	b.click("从消息里认出日程")
	if b.m.dates().On {
		t.Fatal("still on")
	}
}

func TestDatesWords(t *testing.T) {
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		w := words.For(lang).Dates
		for _, why := range []string{"quota", "signin", "unread", "failed", "model"} {
			if w.Because(why) == "" {
				t.Errorf("%s has no words for %s", lang, why)
			}
		}
	}
}

// An older service knows no dates: nothing is offered.
func TestNoDates(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	x := b.m.snap.Peek()
	x.Dates = nil
	b.m.snap.Set(x)
	b.settle()
	if b.tt.HasText("从消息里认出日程") {
		t.Error("a switch with nothing behind it")
	}
}

// The app offers to write them, and where there was a no it leads to the settings.
func TestDatesAllow(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	if b.tt.HasText("写进日历和提醒事项") {
		t.Fatal("offered where nothing writes")
	}
	asked := 0
	b.m.AskCalendar = func() { asked++ }
	b.m.Calendar.Set("unasked")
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
