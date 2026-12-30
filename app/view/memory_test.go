package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) ask(q string) {
	b.Helper()
	b.m.memoAsk.Set(q)
	b.settleFor(320 * time.Millisecond)
}

func TestMemory(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	w := b.m.T.Memory
	b.has(w.Open, w.Settled, w.Where, "八月流水少的 3 笔查清了", w.Waits("供应商对接"), "登录改造上线")
	b.click("八月流水少的 3 笔查清了")
	b.has(w.Came, w.Steps, w.People, w.Places, w.Sessions, w.Notes, w.Why["cited"], "林知夏", "顾北辰", "对账脚本")
	// What is cut is gone from it, and the rest stays.
	b.click(w.Cut + " 顾北辰")
	if b.tt.HasText("顾北辰") || !b.tt.HasText("林知夏") {
		t.Errorf("shown: %q", b.tt.Texts())
	}
	b.click(w.Rename)
	b.click(w.Save)
	b.has("八月流水少的 3 笔查清了")
	// It asks before it forgets, and then goes back to the list.
	b.click(w.Forget)
	b.has("忘掉这件事？")
	b.click(b.m.T.Ask[desk.ForgetThing].Yes)
	b.settle()
	if b.m.memo.Peek().Open != "" || b.tt.HasText("八月流水少的 3 笔查清了") {
		t.Errorf("still there: %q", b.tt.Texts())
	}
}

// Nothing is linked or merged before the user says so, and a merge can be
// taken back.
func TestMemoryMaybe(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	w := b.m.T.Memory
	b.click("八月流水少的 3 笔查清了")
	other := b.m.memo.Peek().One.Maybe[0].Title
	b.has(w.Maybe, w.Hint["session"], w.Hint["words"], "把签好的合同寄回去", w.Dates, "交季度总结", w.Why["agreed"])
	if b.tt.HasText(w.Merged) || b.tt.HasText(w.Why["said"]) {
		t.Error("linked although nobody said so")
	}
	b.click(w.Same + " " + other)
	b.settle()
	b.has(w.Merged, w.Joined, other)
	b.click(w.Yes + " 把签好的合同寄回去")
	b.settle()
	b.has(w.Why["said"])
	if b.tt.HasText(w.Maybe) {
		t.Error("still asks")
	}
	b.click(w.Split + " " + other)
	b.settle()
	if x := b.m.memo.Peek().One; len(x.Parts) != 0 || len(x.Maybe) != 0 {
		t.Errorf("shows %+v", x)
	}
	b.click(b.m.T.Open + " 交季度总结")
	if b.m.Page() != pageDates {
		t.Fatalf("on %s", b.m.Page())
	}
}

// Where no daily report is made, the page says so and has the way out.
func TestMemoryWithoutReports(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	w := b.m.T.Memory
	if b.tt.HasText(w.OffAI) || b.tt.HasText(w.OffPaused) {
		t.Error("a hint for nothing")
	}
	b.alter(func(x *desk.Snapshot) { x.Paused = true })
	b.has(w.OffPaused, b.m.T.ResumeAll)
	b.alter(func(x *desk.Snapshot) { x.Paused, x.AI = false, &desk.AI{} })
	b.has(w.OffAI)
	b.click(w.ChooseAI)
	if b.m.Page() != pageSettings {
		t.Fatalf("on %s", b.m.Page())
	}
}

func TestMemorySearch(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	w := b.m.T.Memory
	b.ask("登录")
	b.has(w.Found, "登录改造上线", w.Answer)
	if b.tt.HasText(w.From) {
		t.Error("an AI was asked although nobody wanted it")
	}
	b.click(w.Answer)
	b.has(w.From, "15:20 发完，没有报错")
	b.ask("服务器密码")
	b.has(w.NotFound, w.NoSecrets)
	b.ask("")
	b.has(w.Open, w.Settled)
}

// The way from somebody to what there is with them, and back.
func TestMemoryOfSomebody(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Memory
	b.m.showPerson("p1")
	b.settleFor(80 * time.Millisecond)
	b.settle()
	b.has(w.With("林知夏"), "导出接口改成每页 50 条")
	b.click("导出接口改成每页 50 条")
	b.has(w.Came)
	if b.m.Page() != pageMemory {
		t.Fatalf("on %s", b.m.Page())
	}
	b.click(b.m.T.Open + " 林知夏")
	if b.m.Page() != pagePeople {
		t.Fatalf("on %s", b.m.Page())
	}
	b.settleFor(80 * time.Millisecond)
	b.click(w.All)
	if x := b.m.memo.Peek(); x.Who != "p1" || len(x.List.Matters) != 2 {
		t.Errorf("shows %+v", x.List)
	}
	b.click(w.All)
	if x := b.m.memo.Peek(); x.Who != "" || len(x.List.Matters) != 5 {
		t.Errorf("shows %+v", x.List)
	}
	// An older shikigami has none.
	b.alter(func(x *desk.Snapshot) { x.Memory = nil })
	for _, p := range b.m.Places() {
		if p.ID == pageMemory {
			t.Error("the page shows")
		}
	}
}

func TestMemoryShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS")
	}
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageMemory)
		b.speak(tag)
		shot := func(name string) {
			f, err := os.Create(filepath.Join(dir, name+"-"+tag+".png"))
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			if err := png.Encode(f, b.tt.Image()); err != nil {
				t.Fatal(err)
			}
		}
		shot("list")
		b.m.openThing("t1")
		b.settle()
		shot("one")
		b.m.showPerson("p1")
		b.settleFor(80 * time.Millisecond)
		b.settle()
		shot("card")
	}
}
