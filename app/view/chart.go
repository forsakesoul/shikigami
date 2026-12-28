package view

import (
	"container/heap"
	"math"
	"slices"

	"github.com/leeguooooo/shikigami/app/desk"
)

// spot is somebody's place in the graph.
type spot struct {
	k       desk.Known
	x, y, r float32
	up      bool // the name is above the picture, away from the middle
	sub     bool // a second line under the name
}

type pt struct{ x, y float32 }

// strand is a line from one to another, given as points. It goes past
// everybody else and past every name.
type strand struct {
	from, to string // IDs; from is empty for the user
	at       []pt   // none where there is no way
}

// chart is where everybody stands: the user in the middle, those they know
// around them, the closer the more recently they talked, and outside those who
// are known through somebody.
type chart struct {
	w, h, cx, cy float32
	rx, lx, ry   float32   // how far the outer ring is, to the right and to the left
	rings        []float32 // as parts of rx and ry
	spots        []spot
	lines        []strand
	split        bool // private life on the left, work on the right
	crowd        bool // too many to draw every line at once
	left         int  // who found no room
}

const (
	meR       = 31
	nameHigh  = 17
	subHigh   = 14
	labelWide = 88
	fewLines  = 16 // with more, a line shows only for whom it is asked
)

type box struct{ x0, y0, x1, y1 float32 }

func (a box) hits(b box, gap float32) bool {
	return a.x0-gap < b.x1 && b.x0-gap < a.x1 && a.y0-gap < b.y1 && b.y0-gap < a.y1
}

// wide is about how wide a name is drawn, at 12.5 points.
func wide(name string) float32 {
	n := float32(0)
	for _, r := range name {
		if r > 0x2e80 {
			n += 12.8
		} else {
			n += 7.4
		}
	}
	return min(n+4, labelWide)
}

func (x spot) label() box {
	high := float32(nameHigh)
	half := wide(x.k.Name) / 2
	if x.sub {
		high, half = high+subHigh, labelWide/2
	}
	if x.up {
		return box{x.x - half, x.y - x.r - 3 - high, x.x + half, x.y - x.r - 3}
	}
	return box{x.x - half, x.y + x.r + 3, x.x + half, x.y + x.r + 3 + high}
}

func (x spot) disc() box { return box{x.x - x.r, x.y - x.r, x.x + x.r, x.y + x.r} }

func (x spot) hits(y spot) bool {
	a, b := [2]box{x.disc(), x.label()}, [2]box{y.disc(), y.label()}
	for _, p := range a {
		for _, q := range b {
			if p.hits(q, 4) {
				return true
			}
		}
	}
	return false
}

// both tells whether somebody is known from work and from private life.
func both(k desk.Known) bool { return k.In(desk.Work) && k.In(desk.Life) }

func (c *chart) point(angle, f float64) (x, y float32) {
	rx := c.rx
	if math.Cos(angle) < 0 {
		rx = c.lx
	}
	return c.cx + float32(math.Cos(angle)*f)*rx, c.cy + float32(math.Sin(angle)*f)*c.ry
}

func (c *chart) spot(k desk.Known, angle, f float64, r float32, sub bool) spot {
	x, y := c.point(angle, f)
	return spot{k: k, x: x, y: y, r: r, up: y < c.cy-c.ry*0.12, sub: sub}
}

// free tells whether somebody can stand there.
func (c *chart) free(x spot, more []spot) bool {
	l := x.label()
	if min(l.x0, x.x-x.r) < 2 || max(l.x1, x.x+x.r) > c.w-2 || min(l.y0, x.y-x.r) < 2 || max(l.y1, x.y+x.r) > c.h-2 {
		return false
	}
	me := box{c.cx - meR, c.cy - meR, c.cx + meR, c.cy + meR}
	if x.disc().hits(me, 8) || l.hits(me, 4) {
		return false
	}
	if c.split {
		// The names of the two halves stand in the corners.
		if d := x.disc(); d.y0 < 32 && (d.x0 < 90 || d.x1 > c.w-90) || l.y0 < 32 && (l.x0 < 90 || l.x1 > c.w-90) {
			return false
		}
		// And what tells of the audience in a third.
		if a := (box{0, c.h - 58, 170, c.h}); x.disc().hits(a, 0) || l.hits(a, 0) {
			return false
		}
	}
	return !slices.ContainsFunc(c.spots, x.hits) && !slices.ContainsFunc(more, x.hits)
}

// half is a part of the circle with the people in it.
type half struct {
	from, to  float64
	near, far []desk.Known
}

// plot finds everybody a place. In the graph of all, private life is on the
// left and work on the right.
func plot(people []desk.Known, circle desk.Circle, w, h float32, sub bool) chart {
	const top = -math.Pi / 2
	split := circle == ""
	middle := w / 2
	blank := func() chart {
		return chart{w: w, h: h, cx: middle, cy: h/2 - 2, rx: max(w-middle-50, 60), lx: max(middle-50, 60), ry: max(h/2-44, 60), split: split}
	}
	var axis []desk.Known
	halves := []half{{from: top, to: top + 2*math.Pi}}
	if split {
		halves = []half{{from: top + .1, to: top + math.Pi - .1}, {from: top + math.Pi + .1, to: top + 2*math.Pi - .1}}
	}
	total := 0
	for _, k := range people {
		i := 0
		if split {
			switch {
			case k.Degree == 1 && both(k):
				axis = append(axis, k)
				total++
				continue
			case k.In(desk.Work):
			case k.In(desk.Life):
				i = 1
			default:
				continue // the audience has a page of its own
			}
		}
		total++
		if k.Degree == 1 {
			halves[i].near = append(halves[i].near, k)
		} else {
			halves[i].far = append(halves[i].far, k)
		}
	}
	// Where nobody is nearer than others, leaders begin.
	led := slices.Clone(halves)
	for i := range led {
		led[i].near = leadersFirst(led[i].near)
	}
	c, ok := sparse(blank(), led, axis, sub)
	if !ok {
		if split {
			// More room for the side with more people.
			work, life := float32(len(halves[0].near)+len(halves[0].far))+4, float32(len(halves[1].near)+len(halves[1].far))+4
			middle = w * min(max(life/(work+life), .3), .7)
		}
		c = many(blank, halves, axis)
	}
	c.left = total - len(c.spots)
	if c.crowd = len(c.spots) > fewLines; !c.crowd {
		for i := range c.spots {
			c.connect(i)
		}
	}
	return c
}

// sparse is for a small number: whoever is known through somebody stands right
// behind them.
func sparse(c chart, halves []half, axis []desk.Known, sub bool) (chart, bool) {
	c.rings = []float32{.59, .97}
	c.onAxis(axis, .6, 23, sub)
	if len(c.spots) < len(axis) {
		return c, false
	}
	for _, h := range halves {
		type unit struct {
			k    desk.Known
			kids []desk.Known
		}
		var units []unit
		slots := 0
		for _, k := range h.near {
			u := unit{k: k}
			for _, x := range h.far {
				if x.Via == k.ID {
					u.kids = append(u.kids, x)
				}
			}
			slots += max(1, len(u.kids))
			units = append(units, u)
		}
		step, a := (h.to-h.from)/float64(max(1, slots)), h.from
		if len(axis) > 0 && c.split {
			// Room at the top for those of both.
			from, to := h.from, h.to
			if from < 0 {
				from += .2
			} else {
				to -= .2
			}
			step, a = (to-from)/float64(max(1, slots)), from
		}
		for _, u := range units {
			n := float64(max(1, len(u.kids)))
			f := .68
			if len(u.kids) > 0 {
				f = .5
			}
			x := c.spot(u.k, a+n*step/2, f, 23, sub)
			if !c.free(x, nil) {
				return c, false
			}
			c.spots = append(c.spots, x)
			for i, k := range u.kids {
				x := c.spot(k, a+step*(float64(i)+.5), .97, 17, false)
				if !c.free(x, nil) {
					// A little further in, where the edge is near.
					if x = c.spot(k, a+step*(float64(i)+.5), .9, 17, false); !c.free(x, nil) {
						return c, false
					}
				}
				c.spots = append(c.spots, x)
			}
			a += n * step
		}
	}
	// Those known through somebody who stands between the halves.
	n := len(c.spots)
	for _, h := range halves {
		rest := h
		rest.far = slices.DeleteFunc(slices.Clone(h.far), func(k desk.Known) bool {
			return slices.ContainsFunc(c.spots, func(x spot) bool { return x.k.ID == k.ID })
		})
		n += len(rest.far)
		c.behind(rest)
	}
	return c, len(c.spots) == n
}

// onAxis places those of both halves on the line between them.
func (c *chart) onAxis(list []desk.Known, first float64, r float32, sub bool) {
	for _, k := range list {
		done := false
		for f := first; f <= .97 && !done; f += .06 {
			for _, a := range []float64{-math.Pi / 2, math.Pi / 2} {
				if x := c.spot(k, a, f, r, sub); c.free(x, nil) {
					c.spots, done = append(c.spots, x), true
					break
				}
			}
		}
	}
}

// many fills one ring after the other, from the middle, with as many as stand
// there evenly without touching. Pictures get smaller before anybody is left
// out.
func many(blank func() chart, halves []half, axis []desk.Known) chart {
	far := 0
	for _, h := range halves {
		far += len(h.far)
	}
	var best chart
	most := -1
	for _, r := range []float32{21, 18, 15} {
		for n := 1; n <= 6; n++ {
			c := blank()
			last := .97
			if far > 0 {
				last = .97 - float64(2*r+34)/float64(c.ry)
			}
			if last < .4 {
				last = .4
			}
			for i := range n {
				f := last
				if n > 1 {
					first := max(.36, float64(meR+2*r+26)/float64(c.ry))
					first = min(first, last)
					f = first + (last-first)*float64(i)/float64(n-1)
				}
				c.rings = append(c.rings, float32(f))
			}
			c.onAxis(axis, float64(c.rings[0]), r, false)
			loose := 0
			for _, h := range halves {
				rest := h.near
				for _, f := range c.rings {
					got := c.even(rest, h, float64(f), r)
					c.spots = append(c.spots, got...)
					rest = rest[len(got):]
				}
				for _, k := range rest {
					if x, ok := c.gap(k, h, r, nil); ok {
						c.spots = append(c.spots, x)
						loose++
					}
				}
			}
			direct := len(c.spots)
			if far > 0 {
				c.rings = append(c.rings, .97)
				for _, h := range halves {
					c.behind(h)
				}
			}
			// Those the user knows count for more than any number of others,
			// full rings for more than large pictures.
			if score := direct*1000 + (len(c.spots)-direct)*12 - loose*25 + int(r)*4 - n; score > most {
				best, most = c, score
			}
		}
	}
	return best
}

// even stands as many of the list as fit on a ring at even distances.
func (c *chart) even(list []desk.Known, h half, f float64, r float32) []spot {
	for n := min(len(list), 40); n > 0; n-- {
		step := (h.to - h.from) / float64(n)
		for _, shift := range []float64{.5, .35, .65} {
			var got []spot
			for i, k := range list[:n] {
				x := c.spot(k, h.from+step*(float64(i)+shift), f, r, false)
				if !c.free(x, got) {
					break
				}
				got = append(got, x)
			}
			if len(got) == n {
				return got
			}
		}
	}
	return nil
}

// gap looks for any free place in a half, the closest to the middle first, or
// to the angle asked for.
func (c *chart) gap(k desk.Known, h half, r float32, near *float64) (best spot, ok bool) {
	const turns = 60
	least := math.Inf(1)
	for f := .3; f <= .98; f += .034 {
		if near != nil && f < .8 {
			continue
		}
		for i := range turns {
			a := h.from + (h.to-h.from)*(float64(i)+.5)/turns
			cost := f
			if near != nil {
				if cost = math.Abs(a-*near) - f/4; math.Abs(a-*near) > .8 {
					continue
				}
			}
			if cost >= least {
				continue
			}
			if x := c.spot(k, a, f, r, false); c.free(x, nil) {
				best, least, ok = x, cost, true
			}
		}
	}
	return best, ok
}

// behind puts people on the outer ring, each near the one they are known
// through.
func (c *chart) behind(h half) {
	for _, k := range h.far {
		via := slices.IndexFunc(c.spots, func(x spot) bool { return x.k.ID == k.Via })
		v := spot{x: c.cx, y: c.cy + 1} // through nobody known here
		if via >= 0 {
			v = c.spots[via]
		}
		rx := c.rx
		if v.x < c.cx {
			rx = c.lx
		}
		a := math.Atan2(float64((v.y-c.cy)/c.ry), float64((v.x-c.cx)/rx))
		for a < h.from-1 {
			a += 2 * math.Pi
		}
		a = min(max(a, h.from), h.to)
		if x, ok := c.gap(k, h, 14, &a); ok {
			c.spots = append(c.spots, x)
		}
	}
}

// connect finds the line that leads to somebody, around everybody in between.
func (c *chart) connect(i int) {
	x := c.spots[i]
	if slices.ContainsFunc(c.lines, func(l strand) bool { return l.to == x.k.ID }) {
		return
	}
	from, v := spot{x: c.cx, y: c.cy, r: meR}, -1
	if x.k.Degree != 1 {
		if v = slices.IndexFunc(c.spots, func(y spot) bool { return y.k.ID == x.k.Via }); v < 0 {
			return
		}
		from = c.spots[v]
	}
	c.lines = append(c.lines, strand{from.k.ID, x.k.ID, c.route(from, x, v, i)})
}

// route is a straight line where nobody is in the way, or else the flattest
// bow that passes everybody. Nil: there is none.
func (c *chart) route(a, b spot, ai, bi int) []pt {
	const parts = 36
	dx, dy := b.x-a.x, b.y-a.y
	long := float32(math.Hypot(float64(dx), float64(dy)))
	if long < 1 {
		return nil
	}
	nx, ny := -dy/long, dx/long
	bow := func(off, lean float32) []pt {
		mx, my := a.x+dx*lean+nx*off, a.y+dy*lean+ny*off
		var out []pt
		for i := range parts + 1 {
			t := float32(i) / parts
			u := 1 - t
			p := pt{u*u*a.x + 2*u*t*mx + t*t*b.x, u*u*a.y + 2*u*t*my + t*t*b.y}
			if apart(p, a) < a.r+2 || apart(p, b) < b.r+2 {
				continue
			}
			if !c.open(p, ai, bi, 5) {
				return nil
			}
			out = append(out, p)
		}
		if len(out) < 2 {
			return nil
		}
		return out
	}
	if at := bow(0, .5); at != nil {
		return at
	}
	for off := float32(14); off <= long*1.1+60; off += 14 {
		for _, lean := range []float32{.5, .25, .75} {
			for _, side := range []float32{1, -1} {
				if at := bow(off*side, lean); at != nil {
					return at
				}
			}
		}
	}
	return c.wind(a, b, ai, bi)
}

// wind goes through the gaps of a crowd: the shortest way over a fine grid,
// with its corners rounded.
func (c *chart) wind(a, b spot, ai, bi int) []pt {
	const cell = 4
	cols, rows := int(c.w/cell)+1, int(c.h/cell)+1
	free := make([]int8, cols*rows) // 0: not looked at yet
	ok := func(i int) bool {
		if free[i] == 0 {
			p := pt{float32(i%cols) * cell, float32(i/cols) * cell}
			if free[i] = -1; apart(p, a) < a.r || apart(p, b) < b.r || c.open(p, ai, bi, 2) {
				free[i] = 1
			}
		}
		return free[i] > 0
	}
	at := func(x spot) int { return int(x.y/cell+.5)*cols + int(x.x/cell+.5) }
	from, to := at(a), at(b)
	cost, back := make([]float32, cols*rows), make([]int32, cols*rows)
	for i := range cost {
		cost[i] = math.MaxFloat32
	}
	far := func(i int) float32 {
		return float32(math.Hypot(float64(i%cols-to%cols), float64(i/cols-to/cols)))
	}
	todo := &queue{{from, far(from)}}
	cost[from] = 0
	for len(*todo) > 0 && cost[to] == math.MaxFloat32 {
		i := heap.Pop(todo).(step).i
		for dy := -1; dy <= 1; dy++ {
			for dx := -1; dx <= 1; dx++ {
				x, y := i%cols+dx, i/cols+dy
				if j := y*cols + x; (dx != 0 || dy != 0) && x >= 0 && y >= 0 && x < cols && y < rows && ok(j) {
					if n := cost[i] + float32(math.Hypot(float64(dx), float64(dy))); n < cost[j]-1e-3 {
						cost[j], back[j] = n, int32(i)
						heap.Push(todo, step{j, n + far(j)})
					}
				}
			}
		}
	}
	if cost[to] == math.MaxFloat32 {
		return nil
	}
	path := []pt{{b.x, b.y}}
	for i := to; i != from; i = int(back[i]) {
		path = append(path, pt{float32(i%cols) * cell, float32(i/cols) * cell})
	}
	path = append(path, pt{a.x, a.y})
	slices.Reverse(path)
	clear := func(p pt) bool { return apart(p, a) < a.r || apart(p, b) < b.r || c.open(p, ai, bi, 1) }
	for range 24 {
		for i := 1; i < len(path)-1; i++ {
			if p := (pt{(path[i-1].x + path[i+1].x) / 2, (path[i-1].y + path[i+1].y) / 2}); clear(p) {
				path[i] = p
			}
		}
	}
	var out []pt
	for _, p := range path {
		if apart(p, a) >= a.r+2 && apart(p, b) >= b.r+2 {
			out = append(out, p)
		}
	}
	if len(out) < 2 {
		return nil
	}
	return out
}

type step struct {
	i    int
	cost float32
}

type queue []step

func (q queue) Len() int           { return len(q) }
func (q queue) Less(i, j int) bool { return q[i].cost < q[j].cost }
func (q queue) Swap(i, j int)      { q[i], q[j] = q[j], q[i] }
func (q *queue) Push(x any)        { *q = append(*q, x.(step)) }
func (q *queue) Pop() any {
	l := *q
	x := l[len(l)-1]
	*q = l[:len(l)-1]
	return x
}

func apart(p pt, x spot) float32 { return float32(math.Hypot(float64(p.x-x.x), float64(p.y-x.y))) }

// open tells whether a line can go through a point, that far from a picture.
func (c *chart) open(p pt, ai, bi int, gap float32) bool {
	if p.x < 3 || p.y < 3 || p.x > c.w-3 || p.y > c.h-3 {
		return false
	}
	if ai >= 0 && apart(p, spot{x: c.cx, y: c.cy}) < meR+gap {
		return false
	}
	for i, x := range c.spots {
		if i != ai && i != bi && apart(p, x) < x.r+gap {
			return false
		}
		if l := x.label(); p.x > l.x0-gap/2 && p.x < l.x1+gap/2 && p.y > l.y0-gap/2 && p.y < l.y1+gap/2 {
			return false
		}
	}
	return true
}
