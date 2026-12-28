package view

import (
	"fmt"
	"math"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
)

func crowd(work, life, both, far int) []desk.Known {
	var out []desk.Known
	put := func(id string, degree int, via string, in ...desk.Circle) {
		k := desk.Known{ID: id, Name: []string{"林知夏", "阿木", "Theo Lindqvist", "欧阳明月"}[len(out)%4], Degree: degree, Via: via}
		for _, c := range in {
			k.Sides = append(k.Sides, desk.Side{Circle: c, Key: id + string(c)})
		}
		out = append(out, k)
	}
	for i := range work {
		put(fmt.Sprint("w", i), 1, "", desk.Work)
	}
	for i := range life {
		put(fmt.Sprint("l", i), 1, "", desk.Life)
	}
	for i := range both {
		put(fmt.Sprint("b", i), 1, "", desk.Work, desk.Life)
	}
	for i := range far {
		put(fmt.Sprint("f", i), 2, fmt.Sprint("w", i%max(1, work)), desk.Work)
	}
	return out
}

// Nobody covers anybody or a name, and no line runs through either, in any
// window and with any number of people.
func TestPlot(t *testing.T) {
	for _, size := range [][2]float32{{368, 380}, {568, 560}, {640, 420}, {900, 640}, {1300, 900}} {
		for _, n := range [][4]int{{0, 0, 0, 0}, {1, 0, 0, 0}, {3, 2, 1, 2}, {6, 6, 0, 8}, {14, 6, 1, 10}, {25, 5, 2, 20}, {30, 10, 0, 0}, {60, 20, 3, 60}} {
			for _, circle := range []desk.Circle{"", desk.Work} {
				t.Run(fmt.Sprint(size, n, circle), func(t *testing.T) {
					var people []desk.Known
					for _, k := range crowd(n[0], n[1], n[2], n[3]) {
						if k.In(circle) {
							people = append(people, k)
						}
					}
					c := plot(people, circle, size[0], size[1], circle != "")
					if len(c.spots)+c.left != len(people) {
						t.Fatal(len(c.spots), c.left, len(people))
					}
					direct, drawn := 0, map[string]bool{}
					for i, a := range c.spots {
						if a.k.Degree == 1 {
							direct++
						}
						for _, b := range c.spots[:i] {
							if a.hits(b) {
								t.Errorf("%s on %s", a.k.ID, b.k.ID)
							}
						}
						if c.split && !both(a.k) && a.k.In(desk.Work) != (a.x > c.cx) {
							t.Errorf("%s is on the wrong side", a.k.ID)
						}
					}
					for i := range c.spots {
						c.connect(i)
					}
					for _, l := range c.lines {
						drawn[l.to] = len(l.at) > 0
						for i, p := range l.at {
							if i > 0 && math.Hypot(float64(p.x-l.at[i-1].x), float64(p.y-l.at[i-1].y)) > 60 {
								t.Errorf("a gap in the line to %s", l.to)
							}
							for _, x := range c.spots {
								if b := x.label(); p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1 {
									t.Errorf("the line to %s runs through the name of %s", l.to, x.k.ID)
								}
								if apart(p, x) < x.r {
									t.Errorf("the line to %s runs through %s", l.to, x.k.ID)
								}
							}
						}
					}
					missing := 0
					for _, x := range c.spots {
						if x.k.Degree == 1 && !drawn[x.k.ID] {
							missing++
						}
					}
					t.Logf("%d of %d directly, %d in all, %d without a line, crowd %v, rings %v", direct, n[0]+n[1]+n[2], len(c.spots), missing, c.crowd, len(c.rings))
					if missing > len(c.spots)/8 {
						t.Errorf("%d without a line", missing)
					}
					if size[0] >= 560 && size[1] >= 560 && n[0]+n[1]+n[2] <= 40 && circle == "" && direct < n[0]+n[1]+n[2] {
						t.Errorf("only %d of %d have a place", direct, n[0]+n[1]+n[2])
					}
				})
			}
		}
	}
}
