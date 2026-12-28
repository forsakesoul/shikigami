package view

import (
	"testing"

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

func TestDates(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.has("新版首页评审", "聊预算", "还没说定", "时间不清楚", "对方想改时间")
	b.click("记下 聊预算")
	b.click("保留 看场地")
	b.click("撤销 新版首页评审")
	if d := b.m.dates(); len(d.Asks) != 1 || len(d.Made) != 2 || d.Made[1].Title != "聊预算" {
		t.Fatalf("%+v", d)
	}
	// Without a time there is nothing to note yet.
	b.click("记下 项目复盘")
	if len(b.m.dates().Asks) != 1 {
		t.Fatal("noted without a time")
	}
}

func TestDatesWords(t *testing.T) {
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		w := words.For(lang).Dates
		for _, why := range []string{"open", "time", "zone", "stranger", "cancelled", "moved"} {
			if w.Why[why] == "" {
				t.Errorf("%s has no words for %s", lang, why)
			}
		}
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
