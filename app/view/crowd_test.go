package view

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// crowd are made-up people of about the number somebody with years of chats
// has, in groups of all sizes.
func (b *bench) crowd(people, groups int) {
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.People, x.Asks, x.Faces = nil, nil, map[string]string{}
		for i := range people {
			app, key, circle := "lark", "ou_c"+itoa(i), desk.Work
			if i%5 > 1 {
				app, key, circle = "wechat", "wechat:c"+itoa(i), desk.Unsorted
				if i%3 == 0 {
					circle = desk.Life
				}
			}
			k := desk.Known{ID: key, Name: "编造" + itoa(i), Talk: talk(min(3, 1+i*4/people)), Accounts: []desk.Handle{{Key: key, App: app, Name: "编造" + itoa(i), By: "main"}}}
			t := *k.Talk
			t.Last = fmt.Sprintf("2026-12-%02d", 1+i%30)
			k.Talk = &t
			side := desk.Side{Circle: circle, App: app, Key: key, Name: k.Name}
			if app == "lark" {
				side.Parts = []desk.Part{{What: "title", Text: "工程师", Sure: true}, {What: "team", Text: "第" + itoa(i%12) + "组"}, {What: "boss", Text: "编造0", To: "ou_c" + itoa(i/50*5), Sure: true}}
			} else {
				side.Parts = []desk.Part{{What: "tone", Text: "casual"}, {What: "met", Text: "群"}}
			}
			k.Sides = []desk.Side{side}
			for g := range 1 + i%3 {
				n := (i*7 + g*31) % groups
				k.Rooms = append(k.Rooms, desk.Room{Chat: "g" + itoa(n), Name: "群" + itoa(n)})
			}
			x.People = append(x.People, k)
		}
		s.Net = &x
	})
}

// again is the same state, as the service sends it anew.
func (b *bench) again(change func([]desk.Known) []desk.Known) {
	x := b.m.snap.Peek()
	n := *x.Net
	n.People = change(slices.Clone(n.People))
	x.Net = &n
	b.m.snap.Set(x)
}

// How long the page takes with hundreds of people: CROWD=1.
func TestCrowdTimes(t *testing.T) {
	if os.Getenv("CROWD") == "" {
		t.Skip()
	}
	for _, n := range []int{180, 400, 700} {
		b := open(t, demo.Normal, pageHome)
		b.tt = ui.NewTester(b.m.Main, 1320, 860)
		b.crowd(n, 120)
		time_ := func(what string, times int, do func(i int)) {
			var all []time.Duration
			for i := range times {
				from := time.Now()
				do(i)
				b.tt.Frame()
				all = append(all, time.Since(from))
			}
			slices.Sort(all)
			t.Logf("%d people, %-22s median %7.2f ms, worst %7.2f ms", n, what, float64(all[len(all)/2].Microseconds())/1000, float64(all[len(all)-1].Microseconds())/1000)
		}
		// What the background hands over is drawn by the page too.
		arrive := func(what string) {
			for {
				select {
				case fn := <-b.todo:
					time_(what, 1, func(int) { fn() })
				case <-time.After(time.Second):
					return
				}
			}
		}
		time_("open", 1, func(int) { b.m.Go(pagePeople) })
		arrive("open, laid out")
		b.settleFor(time.Second)
		time_("nothing", 60, func(int) {})
		time_("sent anew", 12, func(int) { b.again(func(l []desk.Known) []desk.Known { return l }) })
		time_("one talked again", 12, func(i int) {
			b.again(func(l []desk.Known) []desk.Known {
				x := *l[n/2].Talk
				x.Last = fmt.Sprintf("2027-01-%02d", 1+i)
				l[n/2].Talk = &x
				return l
			})
		})
		time_("one more counted", 12, func(i int) {
			b.again(func(l []desk.Known) []desk.Known {
				k := l[n-1]
				k.ID = "wechat:new" + itoa(i)
				k.Name, k.Sides = "新"+itoa(i), []desk.Side{{Circle: desk.Unsorted, App: "wechat", Key: k.ID}}
				k.Accounts = nil
				return append(l, k)
			})
		})
		b.settleFor(time.Second)
		time_("window drawn larger", 12, func(i int) { b.tt.Resize(1320+float32(i)*8, 860) })
		arrive("larger, laid out")
		b.tt.Resize(1320, 860)
		b.settleFor(time.Second)
		var at []ui.Point
		for i := range n {
			if r, ok := b.tt.Find("编造" + itoa(i)); ok {
				at = append(at, ui.Point{X: r.X + r.W/2, Y: r.Y + r.H/2})
			}
		}
		t.Logf("%d in the graph", len(at))
		time_("mouse to another", 40, func(i int) { b.tt.MoveTo(at[i*7%len(at)]) })
		time_("mouse moves on", 60, func(i int) { b.tt.MoveTo(ui.Point{X: 300 + float32(i)*5, Y: 400}) })
		time_("click", 10, func(i int) { b.tt.ClickAt(at[i*11%len(at)]) })
	}
}

// Who is there already stays where they are while others are counted or talked
// with, and nothing of them is made anew.
func TestStaysPut(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.tt = ui.NewTester(b.m.Main, 1320, 860)
	b.crowd(60, 20)
	b.m.Go(pagePeople)
	b.settle()
	seats := func() map[string]ui.Rect {
		out := map[string]ui.Rect{}
		for i := range 60 {
			if r, ok := b.tt.Find("编造" + itoa(i)); ok {
				out[itoa(i)] = r
			}
		}
		return out
	}
	was := seats()
	if len(was) < 40 {
		t.Fatal(len(was))
	}
	same := func(what string, less int) {
		t.Helper()
		is := seats()
		if len(is) != len(was)-less {
			t.Errorf("%s: %d of %d", what, len(is), len(was))
		}
		for id, r := range is {
			if was[id] != r {
				t.Errorf("%s: %s moved from %v to %v", what, id, was[id], r)
			}
		}
	}
	b.again(func(l []desk.Known) []desk.Known {
		x := *l[40].Talk
		x.Last = "2027-01-02"
		l[40].Talk = &x
		return l
	})
	b.settle()
	same("a talk", 0)
	b.again(func(l []desk.Known) []desk.Known {
		k := l[45]
		k.ID, k.Name, k.Accounts = "wechat:new", "新来的", nil
		k.Sides = []desk.Side{{Circle: desk.Unsorted, App: "wechat", Key: k.ID}}
		return append(l, k)
	})
	b.settle()
	same("one more", 0)
	b.has("新来的")
	b.again(func(l []desk.Known) []desk.Known { return slices.Delete(l, 30, 31) })
	b.settle()
	same("one less", 1)
}

// However many come and go, nobody stands on anybody, all are in their ring,
// and nobody is lost.
func TestAfter(t *testing.T) {
	people := crowd(9, 40, 30, 20, 2)
	name := func(int) string { return "" }
	for _, circle := range []desk.Circle{"", desk.Work} {
		in := slices.DeleteFunc(slices.Clone(people), func(k desk.Known) bool { return !k.In(circle) })
		c, _ := fit(in[:len(in)*3/4], circle, 1100, 800, false, func(int) float32 { return 90 }, name, kindOf)
		kept := 0
		for n := len(in) * 3 / 4; n <= len(in); n++ {
			next, left, ok := c.after(in[:n])
			if !ok {
				next, left = fit(in[:n], circle, 1100, 800, false, func(int) float32 { return 90 }, name, kindOf)
			} else {
				kept++
			}
			c = next
			if len(c.spots)+left != len(without(in[:n], circle)) {
				t.Fatal(circle, n, len(c.spots), left)
			}
			for i, a := range c.spots {
				if c.index[a.k.ID] != i {
					t.Error("lost", a.k.ID)
				}
				for _, x := range c.spots[:i] {
					if a.hits(x) {
						t.Errorf("%s on %s", a.k.ID, x.k.ID)
					}
				}
				if c.split && !both(a.k) && a.k.In(desk.Work) != (a.x > c.cx) {
					t.Errorf("%s is on the wrong side", a.k.ID)
				}
			}
		}
		if kept < 5 {
			t.Errorf("%q: placed anew all but %d times", circle, kept)
		}
	}
}

// SHOTS=dir draws it, to look at: opened, after one more was counted, with
// somebody chosen, and an empty private life.
func TestCrowdShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	b := open(t, demo.Normal, pageHome)
	b.tt = ui.NewTester(b.m.Main, 1320, 860)
	b.crowd(180, 40)
	b.m.Go(pagePeople)
	b.settle()
	draw := func(name string) {
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, "crowd-"+name+".png"), b.tt.Image())
	}
	draw("open")
	b.again(func(l []desk.Known) []desk.Known {
		k := l[45]
		k.ID, k.Name, k.Accounts = "wechat:new", "新来的", nil
		k.Sides = []desk.Side{{Circle: desk.Unsorted, App: "wechat", Key: k.ID}}
		return append(l, k)
	})
	draw("one-more")
	b.click("编造2")
	draw("chosen")
	b.alter(func(s *desk.Snapshot) { s.Net = &desk.Net{Readings: s.Net.Readings, Counted: s.Net.Counted} })
	b.newcomers(5)
	b.again(func(l []desk.Known) []desk.Known {
		for i := range 3 {
			l[i].Could = true
		}
		return l
	})
	b.click(b.m.T.Net.Life)
	draw("empty")
}

// Whom the user talks with alone comes before those they only answered in a
// group, however lately that was.
func TestClosestFirst(t *testing.T) {
	who := func(id string, x desk.Talk) desk.Known { return desk.Known{ID: id, Talk: &x} }
	got := ""
	for _, k := range closestFirst([]desk.Known{
		who("d", desk.Talk{Ring: 2, Group: "2026-12-31"}),
		who("c", desk.Talk{Ring: 2, Days: 1, Long: 1, Last: "2026-12-30"}),
		who("e", desk.Talk{Ring: 3}),
		{ID: "f"},
		who("b", desk.Talk{Ring: 2, Long: 15, Last: "2026-11-20"}),
		who("a", desk.Talk{Ring: 1, Days: 5, Long: 9, Last: "2026-12-29"}),
	}) {
		got += k.ID
	}
	if got != "abcdef" {
		t.Error(got)
	}
}

// While a layout is being made, a second and a third are asked for: only the
// last is made after it, and nothing older shows.
func TestLone(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	var one lone
	var shown []int
	hold := make(chan bool)
	ask := func(n int) {
		one.do(b.m, func() func() {
			if n == 1 {
				<-hold
			}
			return func() { shown = append(shown, n) }
		})
	}
	ask(1)
	ask(2)
	ask(3)
	hold <- true
	b.settle()
	if len(shown) != 1 || shown[0] != 3 {
		t.Error(shown)
	}
	ask(4)
	one.drop()
	b.settle()
	if len(shown) != 1 {
		t.Error("dropped, and shown", shown)
	}
}
