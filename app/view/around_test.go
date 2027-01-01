package view

import (
	"context"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func openMap(t *testing.T, scene demo.Scene, tag string, w, h float32) *bench {
	t.Helper()
	b := &bench{T: t, d: demo.New(scene, tag), todo: make(chan func(), 64)}
	b.d.Delay = 0
	b.m = NewModel(b.d, words.For(tag), func(fn func()) { b.todo <- fn })
	b.m.Go(pageMemory)
	b.tt = ui.NewTester(b.m.Main, w, h)
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	return b
}

func (b *bench) middle() string { return b.m.memo.Peek().Map.Centre.Name }

// From one thing to the next, and all the way back.
func TestMapSteps(t *testing.T) {
	b := openMap(t, demo.Normal, "zh-Hans", 1240, 800)
	w := b.m.T.Memory
	b.has(w.Recent, "八月流水少的 3 笔查清了", w.More(1))
	b.click("八月流水少的 3 笔查清了")
	b.has(w.Linked, w.Kind["word"]+" · "+w.Why["topic"], w.Story)
	b.click("流水单号")
	if b.middle() != "流水单号" {
		t.Fatalf("in the middle: %s", b.middle())
	}
	b.has(w.Often([]string{"对账"}), w.Together(2))
	b.click(w.Back)
	if b.middle() != "八月流水少的 3 笔查清了" {
		t.Fatalf("in the middle: %s", b.middle())
	}
	b.click(w.Story)
	b.has(w.Came, w.Words, "流水单号")
	b.m.recalled(func(x *memoed) { x.Open = "" })
	b.settle()
	b.has(w.Linked)
	b.click("流水单号")
	b.click(w.Recent)
	if x := b.m.memo.Peek(); len(x.Way) != 0 || x.Map.Centre.Ref != "" {
		t.Fatalf("not at the beginning: %+v", x.Way)
	}
	// By key, too.
	b.click("八月流水少的 3 笔查清了")
	b.click("流水单号")
	b.tt.Key(ui.Cmd, ui.KeyBracketLeft)
	b.settle()
	b.tt.Key(0, ui.KeyEscape)
	b.settle()
	if x := b.m.memo.Peek(); len(x.Way) != 0 {
		t.Fatalf("still on the way: %+v", x.Way)
	}
}

// What is mentioned goes to the middle, with the rest of what was found beside it.
func TestMapSearch(t *testing.T) {
	b := openMap(t, demo.Normal, "zh-Hans", 1240, 800)
	w := b.m.T.Memory
	b.ask("登录")
	b.has(w.Found, w.Answer)
	b.click(w.Kind["word"] + " 登录")
	if b.middle() != "登录" {
		t.Fatalf("in the middle: %s", b.middle())
	}
	b.has(w.FoundToo, "登录改造上线")
	b.ask("服务器密码")
	b.has(w.NotFound, w.NoSecrets)
	b.ask("")
	if b.middle() != "登录" {
		t.Error("the map went away")
	}
	b.has(w.Linked)
}

// A word gets the name of another one or goes, and both can be taken back.
func TestMapWords(t *testing.T) {
	b := openMap(t, demo.Normal, "zh-Hans", 1240, 1600)
	w := b.m.T.Memory
	b.m.stepTo(stop{"word", "work:流水单号", "流水单号"})
	b.settle()
	b.click(w.NameWord)
	b.has(w.NameWordSub)
	b.m.Do(desk.Action{Do: desk.NameWord, ID: "work:流水单号", Text: "对账", Name: "对账"})
	b.settle()
	if b.middle() != "对账" {
		t.Fatalf("in the middle: %s", b.middle())
	}
	b.has(w.AlsoCalled, "流水单号")
	b.click(w.PartWord + " 流水单号")
	if x := b.m.memo.Peek().Map.Centre; len(x.Also) != 0 {
		t.Errorf("still called %v", x.Also)
	}
	b.click(w.DropWord)
	if x := b.m.memo.Peek(); len(x.Way) != 0 || slices.ContainsFunc(x.Map.Far, func(y desk.Mote) bool { return y.Name == "对账" }) {
		t.Errorf("it is still there: %+v", x.Way)
	}
	b.m.MemoryList.Set(1)
	b.settle()
	b.has(w.Dropped)
	b.click(w.PutBack + " 对账")
	if b.tt.HasText(w.Dropped) {
		t.Error("still dropped")
	}
}

// Whatever is known, something is drawn, and what stands alone says why.
func TestMapOfLittle(t *testing.T) {
	b := openMap(t, demo.Empty, "zh-Hans", 1240, 800)
	b.has(b.m.T.Memory.Yours, b.m.T.Memory.Empty)
	b = openMap(t, demo.Normal, "zh-Hans", 1240, 800)
	b.m.recalled(func(x *memoed) {
		x.mapped([]stop{{"note", "a.md", "a"}}, desk.Around{Centre: &desk.Mote{Kind: "note", Ref: "a.md", Name: "a"}})
	})
	b.settle()
	b.has(b.m.T.Memory.Alone["note"])
}

type older struct{ *demo.Service }

func (older) Around(context.Context, string, string) (desk.Around, error) { return desk.Around{}, nil }

// An older shikigami has the list alone.
func TestMapOfOlder(t *testing.T) {
	b := &bench{T: t, d: demo.New(demo.Normal, "zh-Hans"), todo: make(chan func(), 64)}
	b.d.Delay = 0
	b.m = NewModel(older{b.d}, words.For("zh-Hans"), func(fn func()) { b.todo <- fn })
	b.m.Go(pageMemory)
	b.tt = ui.NewTester(b.m.Main, 1080, 1400)
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	b.has(b.m.T.Memory.Settled)
	if slices.Contains(b.tt.Texts(), b.m.T.Net.AsMap) { // a group may have the word in its name
		t.Error("offers a map")
	}
}

// fullMap is as much as there can be on a map.
func fullMap(turn int) desk.Around {
	kinds := []string{"matter", "word", "person", "session", "date", "chat", "note", "project"}
	name := []string{"Refunds booked twice", "回调", "顾北辰", "ledger script", "周四对账会", "对账联调群", "Settlement rules", "退款重复入账"}
	a := desk.Around{Centre: &desk.Mote{Kind: kinds[turn%8], Ref: fmt.Sprint("c", turn), Name: "八月流水少的 3 笔查清了"}}
	for i := range 8 {
		a.Near = append(a.Near, desk.Mote{Kind: kinds[(i+turn)%8], Ref: fmt.Sprint("n", turn+i), Name: name[(i*3+turn)%8], Close: 1 - float32(i)*.1, Tie: desk.Bond{Why: "together", N: 4}})
		if a.Near[i].Kind == "matter" {
			a.Near[i].State, a.Near[i].Waits = "waits", "me"
		}
	}
	for i := range 14 {
		x := desk.Mote{Kind: kinds[(i*5+turn)%8], Ref: fmt.Sprint("f", turn+i), Name: name[(i+turn*3)%8], Of: []desk.Bond{{I: (i * 3) % 8, Why: "given"}}}
		if i%4 == 0 {
			x.Of = append(x.Of, desk.Bond{I: (i*3 + 1) % 8, Why: "given"})
		}
		a.Far = append(a.Far, x)
	}
	return a
}

// Nothing stands on anything else, few lines run behind something that they do
// not belong to, and a reason covers no name.
func TestMapIsLegible(t *testing.T) {
	for _, size := range [][2]float32{{940, 748}, {547, 434}, {700, 600}, {1400, 900}} {
		for turn := range 8 {
			a, all := fitting(fullMap(turn), size[0], size[1])
			for i, x := range all {
				if o := x.box(0); o.x0 < 0 || o.y0 < 40 || o.x1 > size[0] || o.y1 > size[1]-40 {
					t.Errorf("%v %d: %d is outside: %+v", size, turn, i, x)
				}
				for j := i + 1; j < len(all); j++ {
					if x.box(0).hits(all[j].box(0), 0) {
						t.Errorf("%v %d: %d on %d", size, turn, i, j)
					}
				}
			}
			// The first ring goes all the way round, and its lines can be seen.
			gx, gy := clearOf(size[0])
			if size[0] < 600 { // eight around it is much there
				gx, gy = gx/2, gy/2
			}
			var round []float64
			for i, x := range all[1 : 1+len(a.Near)] {
				c := all[0]
				dx, dy := x.x-c.x, x.y-c.y
				if max(dx, -dx)-(x.w+c.w)/2 < gx-3 && max(dy, -dy)-(x.h+c.h)/2 < gy-3 {
					t.Errorf("%v %d: %d is close to the middle", size, turn, i+1)
				}
				round = append(round, math.Atan2(float64(dy/size[1]), float64(dx/size[0])))
			}
			slices.Sort(round)
			for i, x := range round {
				next := round[(i+1)%len(round)]
				if i == len(round)-1 {
					next += 2 * math.Pi
				}
				if next-x > 1.9 {
					t.Errorf("%v %d: nothing over %.1f of the round", size, turn, next-x)
				}
			}
			behind, near := 0, 0
			for _, l := range strands(a, all) {
				hit := false
				for i, x := range all {
					for p := float32(.04); p < 1; p += .02 {
						if px, py := along(all[l.from], all[l.to], l.bend, p); i != l.from && i != l.to && x.box(0).hits(box{px, py, px, py}, 0) {
							hit = true
						}
					}
				}
				if hit {
					behind++
				}
				if hit && l.from == 0 {
					near++
				}
				if l.from == 0 {
					x, y := reasonAt(l, all, 170, 24, size[0], size[1])
					for i, o := range all {
						if o.box(0).hits((berth{x, y, 170, 24}).box(0), 0) {
							t.Errorf("%v %d: a reason on %d", size, turn, i)
						}
					}
				}
			}
			if small := size[0] < 800; near > 0 && !small || near > 1 || behind > 3 {
				t.Errorf("%v %d: %d lines run behind something, %d of them from the middle", size, turn, behind, near)
			}
		}
	}
}

func TestMapShots(t *testing.T) {
	dir := os.Getenv("MAPS")
	if dir == "" {
		t.Skip("MAPS")
	}
	for _, tag := range words.Tags {
		shot := func(b *bench, name string) {
			b.settleFor(80 * time.Millisecond)
			b.settle()
			b.tt.Advance(2 * time.Second)
			for _, dark := range []bool{false, true} {
				b.tt.SetDark(dark)
				b.tt.Frame()
				shoot(t, filepath.Join(dir, name+"-"+tag[:2]+map[bool]string{true: "-dark", false: "-light"}[dark]+".png"), b.tt.Image())
			}
			b.tt.SetDark(false)
		}
		b := openMap(t, demo.Normal, tag, 1240, 800)
		shot(b, "1-open")
		b.click(b.m.memo.Peek().Map.Near[0].Name)
		shot(b, "2-matter")
		b.click(find(b.m.memo.Peek().Map.Near, func(x desk.Mote) bool { return x.Kind == "word" }).Name)
		shot(b, "3-word")
		b.ask(find(b.m.memo.Peek().Map.Far, func(x desk.Mote) bool { return x.Kind == "person" }).Name)
		shot(b, "4-search")
		shot(openMap(t, demo.Empty, tag, 1240, 800), "5-empty")
		n := openMap(t, demo.Normal, tag, 760, 800)
		n.click(n.m.memo.Peek().Map.Near[0].Name)
		shot(n, "6-narrow")
	}
}
