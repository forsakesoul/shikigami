package view

import (
	"fmt"
	"math"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

func crowd(often, some, never, life, both int) []desk.Known {
	var out []desk.Known
	put := func(id string, ring int, in ...desk.Circle) {
		k := desk.Known{ID: id, Name: []string{"林知夏", "阿木", "Theo Lindqvist", "欧阳明月"}[len(out)%4], Talk: &desk.Talk{Ring: ring}}
		for _, c := range in {
			x := desk.Side{Circle: c, Key: id + string(c)}
			if c == desk.Work && len(out)%6 > 0 {
				x.App, x.Parts = "lark", []desk.Part{{What: "team", Text: []string{"海棠组", "银杏组", "Payments", "白桦组"}[len(out)*7%4]}}
			}
			if c == desk.Life && len(out)%5 > 0 {
				x.Parts = []desk.Part{{What: "relation", Text: "x", Kind: kinds[len(out)%5]}}
			}
			k.Sides = append(k.Sides, x)
		}
		out = append(out, k)
	}
	for ring, n := range []int{often, some, never} {
		for i := range n {
			put(fmt.Sprint("w", ring, i), ring+1, desk.Work)
		}
	}
	for i := range life {
		put(fmt.Sprint("l", i), i%3+1, desk.Life)
	}
	for i := range both {
		put(fmt.Sprint("b", i), 1, desk.Work, desk.Life)
	}
	return out
}

// Nobody covers anybody or a name, everybody is in their own ring, and no line
// runs through a picture or a name, in any window and with any number.
func TestPlot(t *testing.T) {
	name := func(n int) string { return []string{"", "常聊 · 近 30 天 8 天以上", "聊过", "没聊过"}[n] }
	for _, size := range [][2]float32{{368, 380}, {568, 560}, {640, 420}, {900, 640}, {1300, 900}} {
		for _, n := range [][5]int{{}, {0, 0, 1, 0, 0}, {3, 1, 2, 2, 1}, {6, 8, 4, 6, 0}, {9, 23, 3, 5, 1}, {12, 60, 60, 16, 2}, {2, 4, 2, 30, 1}} {
			for _, circle := range []desk.Circle{"", desk.Work, desk.Life} {
				t.Run(fmt.Sprint(size, n, circle), func(t *testing.T) {
					var people []desk.Known
					for _, k := range crowd(n[0], n[1], n[2], n[3], n[4]) {
						if k.In(circle) {
							people = append(people, k)
						}
					}
					c := plot(people, circle, size[0], size[1], circle != "", false, name, func(k desk.Known) string { return words.For("zh-Hans").Net.Relates[kindOf(k)] })
					if len(c.spots)+c.left != len(people) {
						t.Fatal(len(c.spots), c.left, len(people))
					}
					last := 0.
					for _, o := range c.rings {
						if o.at[0] <= last {
							t.Errorf("ring %d begins inside another", o.n)
						}
						last = o.at[len(o.at)-1]
					}
					for i, a := range c.spots {
						for _, b := range c.spots[:i] {
							if a.hits(b) {
								t.Errorf("%s on %s", a.k.ID, b.k.ID)
							}
						}
						if c.split && !both(a.k) && a.k.In(desk.Work) != (a.x > c.cx) {
							t.Errorf("%s is on the wrong side", a.k.ID)
						}
						rx := c.rx
						if a.x < c.cx {
							rx = c.lx
						}
						f, near := math.Hypot(float64((a.x-c.cx)/rx), float64((a.y-c.cy)/c.ry)), false
						for _, x := range c.orbit(a.k).at {
							near = near || math.Abs(x-f) < aside+.01
						}
						if !near {
							t.Errorf("%s is not in ring %d", a.k.ID, ringOf(a.k))
						}
					}
					drawn, missing := 0, 0
					for _, to := range c.spots {
						if ringOf(to.k) == 3 {
							continue
						}
						line := c.path("me", to.k.ID)
						if drawn++; len(line) == 0 {
							missing++
						}
						for i, p := range line {
							if i > 0 && math.Hypot(float64(p.x-line[i-1].x), float64(p.y-line[i-1].y)) > 60 {
								t.Errorf("a gap in the line to %s", to.k.ID)
							}
							for _, x := range c.spots {
								if b := x.label(); p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1 {
									t.Errorf("the line to %s runs through the name of %s", to.k.ID, x.k.ID)
								}
								if apart(p, x) < x.r {
									t.Errorf("the line to %s runs through %s", to.k.ID, x.k.ID)
								}
							}
						}
					}
					t.Logf("%d of %d, %d away from their team, %d of %d without a line, rings %v, %d captions", len(c.spots), len(people), c.strays, missing, drawn, c.rings, len(c.captions))
					if missing > drawn/6 {
						t.Errorf("%d of %d without a line", missing, drawn)
					}
					if size[0] >= 900 && len(people) <= 45 && c.left > 0 {
						t.Errorf("%d have no place", c.left)
					}
				})
			}
		}
	}
}

// With 40 people in the usual window everybody can still be recognised, and
// those the user talks to often are larger.
func TestPictureSize(t *testing.T) {
	c := plot(crowded(40), "", 767, 660, false, false, func(int) string { return "常聊 · 近 30 天 8 天以上" }, kindOf)
	if c.left > 0 {
		t.Errorf("%d have no place", c.left)
	}
	for _, x := range c.spots {
		if least := map[bool]float32{true: 20, false: 17}[ringOf(x.k) == 1]; x.r < least {
			t.Errorf("%s in ring %d is only %v wide", x.k.ID, ringOf(x.k), x.r*2)
		}
	}
}

func TestTies(t *testing.T) {
	who := func(id, boss string, sure bool) desk.Known {
		return desk.Known{ID: "id-" + id, Sides: []desk.Side{{App: "lark", Key: id, Parts: []desk.Part{{What: "boss", To: boss, Sure: sure}}}}}
	}
	up := tied([]desk.Known{who("a", "b", true), who("b", "c", false), who("c", "", true), who("d", "b", true), who("x", "y", true), who("y", "x", true), who("e", "me", true)}, []desk.Part{{What: "boss", To: "c", Sure: true}})
	if got := fmt.Sprint(up.above("id-a")); got != "[{id-a id-b true} {id-b id-c false}]" {
		t.Error("above", got)
	}
	if got := fmt.Sprint(up.under("id-b")); got != "[{id-a id-b true} {id-d id-b true}]" {
		t.Error("under", got)
	}
	if got := fmt.Sprint(up.shared("id-a")); got != "[{me id-c true}]" {
		t.Error("shared", got)
	}
	if got := up.shared("id-e"); got != nil {
		t.Error("they report to the user", got)
	}
	if got := up.above("id-x"); len(got) != 1 {
		t.Error("round and round", got)
	}
}
