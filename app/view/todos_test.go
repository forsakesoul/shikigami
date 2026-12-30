package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) duty(id string) *desk.Todo {
	for _, x := range b.m.todos().Items {
		if x.ID == id {
			return &x
		}
	}
	return nil
}

// It is off at first, and says what it reads and where it writes before.
func TestTodosAskFirst(t *testing.T) {
	b := open(t, demo.Empty, pageTodos)
	b.has("从邮件里找出要你办的事")
	b.click("先列给我看")
	q := b.m.question.Peek()
	if q == nil || q.Action.Do != desk.TodoLevel || b.m.todos().Level != "off" {
		t.Fatalf("not asked first: %+v", q)
	}
	b.has("me@example.com")
	b.click("打开")
	if b.m.todos().Level != "list" {
		t.Fatal(b.m.todos().Level)
	}
}

func TestTodos(t *testing.T) {
	b := open(t, demo.Normal, pageTodos)
	b.has("要你办的 · 2", "没有自动记，你来挑 · 2", "办完的 · 1", "看起来办完了", "小心，你没联系过这个人，对方要你付款、点链接", "今天自动记满了", "在「式神待办」列表里。用 iCloud 的话，手机上也有，在哪边勾掉都算")
	// What the sessions want decided is something else, and the page says where.
	b.has("这里是别人要你去办的事。会话等你点头的，在「" + b.m.T.Home + "」的「" + b.m.T.ForYou + "」里。")
	b.click("办完了 回诺拉：场地定哪一家")
	b.click("记下 填一下参会信息")
	b.click("不用办 付七月的电费")
	b.click("还没办完 确认发布会的时间")
	if !b.duty("t1").Done || b.duty("t4").Held != "" || b.duty("t3") != nil || b.duty("t5").Done {
		t.Fatalf("%+v", b.m.todos().Items)
	}
	b.click("看信 填一下参会信息")
	b.has("参会登记\n填一下参会信息")
	b.click("看信 填一下参会信息")
	if b.m.todos().Open != nil {
		t.Error("still open")
	}
	b.click("关")
	if b.m.todos().Level != "off" || b.tt.HasText("同步到「提醒事项」") {
		t.Error("still on")
	}
}

// Each thing that is missing on the way to Reminders has its one step.
func TestTodosReminders(t *testing.T) {
	b := open(t, demo.Paused, pageTodos)
	b.click("允许")
	if b.m.todos().Reminders != "ok" {
		t.Error(b.m.todos().Reminders)
	}
	b = open(t, demo.Trial, pageTodos)
	b.click("去装")
	if b.m.page.Peek() != pageTools || b.m.toolOn.Peek() != remindersTool {
		t.Error(b.m.page.Peek(), b.m.toolOn.Peek())
	}
}

func TestTodosWords(t *testing.T) {
	for _, lang := range words.Tags {
		w := words.For(lang).Todos
		for _, how := range []string{"none", "access", "denied", "list", "failed"} {
			if w.Reminders[how] == "" {
				t.Errorf("%s has no words for %s", lang, how)
			}
		}
		for _, held := range []string{"withheld", "careful", "stranger", "unsure", "full"} {
			if w.Why(held, []string{"money", "link", "data"}) == "" {
				t.Errorf("%s has no words for %s", lang, held)
			}
		}
		for _, by := range []string{"reply", "said", "user"} {
			if w.EndedBy(by, "") == "" {
				t.Errorf("%s has no words for %s", lang, by)
			}
		}
	}
}

func TestTodosShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		scene      demo.Scene
		dark       bool
	}{{"todos-zh", "zh-Hans", demo.Normal, false}, {"todos-dark", "zh-Hans", demo.Paused, true}, {"todos-en", "en", demo.Trial, false}, {"todos-ja", "ja", demo.Offline, false}, {"todos-es", "es", demo.Normal, false}, {"todos-off", "zh-Hans", demo.Empty, false}} {
		b := open(t, x.scene, pageTodos)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 960)
		b.tt.SetDark(x.dark)
		b.settle()
		b.tt.Advance(time.Second)
		f, err := os.Create(filepath.Join(dir, x.name+".png"))
		if err != nil {
			t.Fatal(err)
		}
		if err := png.Encode(f, b.tt.Image()); err != nil {
			t.Fatal(err)
		}
		_ = f.Close()
	}
}
