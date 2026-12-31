package view

import (
	"cmp"
	"container/heap"
	"math"
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// spot is somebody's place in the graph.
type spot struct {
	k       desk.Known
	x, y, r float32
	up      bool    // the name is above the picture, away from the middle
	sub     bool    // a second line under the name
	a       float64 // the direction, as seen from the user
}

// stand is what of a spot others keep clear of. It is small: a chart compares
// them a million times.
type stand struct {
	x, y, r     float32
	disc, label box
}

func (x spot) stand() stand { return stand{x.x, x.y, x.r, x.disc(), x.label()} }

type pt struct{ x, y float32 }

// orbit is a ring: 1 those the user talks to often, 2 those they talked to, 3
// those they never did; 0 while that is not known. It can hold several rows of
// people, with its line in the middle of them.
type orbit struct {
	n  int
	f  float32   // as a part of rx and ry
	at []float64 // the rows
}

// sign is a word in the graph: the name of a ring on its line, or of a team
// at the edge.
type sign struct {
	text string
	ring int // 0: a team
	box  box
}

// chart is where everybody stands: the user in the middle, and around them
// the rings. Those of one team stand side by side.
type chart struct {
	w, h, cx, cy float32
	rx, lx, ry   float32 // how far the outer ring is, to the right and to the left
	rings        []orbit
	spots        []spot
	captions     []sign
	taken        []box // where nobody can stand
	paths        map[string][]pt
	row          map[string]float64 // by ID, how far out somebody of a ring with several rows belongs: 0 to 1
	split        bool               // private life on the left, work on the right
	corner       float32            // so wide are the names of the halves
	crowd        bool               // too many to draw every line at once
	left         int                // who found no room
	strays       int                // who stands away from their team
	stands       []stand            // of the spots
	index        map[string]int     // of the spots, by ID
	r            float32            // how large the pictures are
	sub          bool               // with a second line under the names
	circle       desk.Circle
	of           func(desk.Known) string // the team or the kind they stand with
	known        map[string]place        // everybody it was made for, with room or without
	first, moved int                     // how many it had when all were placed at once, and how many came or went since
}

// place is what decides where somebody stands.
type place struct {
	ring, half int
	team, name string
}

func (c *chart) put(x spot) {
	if c.index == nil {
		c.index = map[string]int{}
	}
	c.index[x.k.ID] = len(c.spots)
	c.spots = append(c.spots, x)
	c.stands = append(c.stands, x.stand())
}

const (
	meR       = 31
	nameHigh  = 17
	aside     = .04 // how far somebody may stand beside the line of their ring
	subHigh   = 14
	labelWide = 88
	fewLines  = 16 // with more, a line shows only for whom it is asked
)

type box struct{ x0, y0, x1, y1 float32 }

func (a box) hits(b box, gap float32) bool {
	return a.x0-gap < b.x1 && b.x0-gap < a.x1 && a.y0-gap < b.y1 && b.y0-gap < a.y1
}

// wide is about how wide a name is drawn, at 12.5 points.
func wide(name string) float32 { return min(wideAt(name, 12.5)+4, labelWide) }

func wideAt(text string, points float32) (n float32) {
	for _, r := range text {
		if r > 0x2e80 {
			n += 1.024 * points
		} else {
			n += .592 * points
		}
	}
	return n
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

func (x spot) hits(y spot) bool { a, b := x.stand(), y.stand(); return a.hits(&b) }

func (x *stand) hits(y *stand) bool {
	// Most are far away.
	if dx, dy := x.x-y.x, x.y-y.y; dx > 110 || dx < -110 || dy > 110 || dy < -110 {
		return false
	}
	return x.disc.hits(y.disc, 4) || x.disc.hits(y.label, 4) || x.label.hits(y.disc, 4) || x.label.hits(y.label, 4)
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
	if ringOf(k) == 1 {
		r += 3 // those the user talks to often are larger
	}
	return spot{k: k, x: x, y: y, r: r, up: y < c.cy-c.ry*0.12, sub: sub, a: angle}
}

// free tells whether somebody can stand there.
func (c *chart) free(x spot) bool {
	at := x.stand()
	l, disc := at.label, at.disc
	if min(l.x0, x.x-x.r) < 2 || max(l.x1, x.x+x.r) > c.w-2 || min(l.y0, x.y-x.r) < 2 || max(l.y1, x.y+x.r) > c.h-2 {
		return false
	}
	me := box{c.cx - meR, c.cy - meR, c.cx + meR, c.cy + meR}
	if disc.hits(me, 8) || l.hits(me, 4) {
		return false
	}
	if c.split {
		// The names of the two halves stand in the corners.
		if d := disc; d.y0 < 32 && (d.x0 < c.corner || d.x1 > c.w-90) || l.y0 < 32 && (l.x0 < c.corner || l.x1 > c.w-90) {
			return false
		}
		// And what tells of the audience in a third.
		if a := (box{0, c.h - 58, 170, c.h}); disc.hits(a, 0) || l.hits(a, 0) {
			return false
		}
	}
	if slices.ContainsFunc(c.taken, func(b box) bool { return disc.hits(b, 3) || l.hits(b, 3) }) {
		return false
	}
	for i := range c.stands {
		if at.hits(&c.stands[i]) {
			return false
		}
	}
	return true
}

// sector is the part of the circle that belongs to a team, or to those whose
// team is not known.
type sector struct {
	team     string
	people   []desk.Known
	from, to float64
}

func ringOf(k desk.Known) int {
	if k.Talk == nil {
		return 0
	}
	return k.Talk.Ring
}

// kindOf is the kind of relation of somebody in private life, or none.
func kindOf(k desk.Known) string {
	for _, x := range k.Sides {
		if p := x.Of("relation"); x.Circle == desk.Life && p.Kind != "" {
			return p.Kind
		}
	}
	return ""
}

func teamOf(k desk.Known) string {
	for _, x := range k.Sides {
		if p := x.Of("team"); x.App == "lark" && p.Text != "" {
			return strings.TrimSpace(p.Text)
		}
	}
	return ""
}

// teams sorts people by team, by the name of the team so that it stays where it
// is, and those without one last. In private life the kind of relation is the
// team.
func teams(people []desk.Known, teamOf func(desk.Known) string) (out []sector) {
	at := map[string]int{}
	for _, k := range people {
		t := teamOf(k)
		i, ok := at[strings.ToLower(t)]
		if !ok {
			i = len(out)
			at[strings.ToLower(t)] = i
			out = append(out, sector{team: t})
		}
		out[i].people = append(out[i].people, k)
	}
	slices.SortStableFunc(out, func(a, b sector) int {
		if (a.team == "") != (b.team == "") {
			return cmp.Compare(b.team, a.team)
		}
		return cmp.Compare(a.team, b.team)
	})
	return out
}

// middleFirst puts who leads in the middle of the list and the others around.
func middleFirst(people []desk.Known) []desk.Known {
	var out []desk.Known
	for i, k := range leadersFirst(people) {
		if i%2 == 0 {
			out = append(out, k)
		} else {
			out = append([]desk.Known{k}, out...)
		}
	}
	return out
}

// plot finds everybody a place. In the graph of all, private life is on the
// left and work on the right. name is what stands on the line of a ring; kind names the relation of
// somebody in private life.
// foot is half as wide as what stands at the bottom.
func plot(people []desk.Known, circle desk.Circle, w, h float32, sub bool, foot float32, name func(ring int) string, kind func(desk.Known) string) chart {
	const top = -math.Pi / 2
	split := circle == ""
	var work, life, axis []desk.Known
	count := map[int]int{}
	for _, k := range people {
		switch {
		case !split:
			work = append(work, k)
		case both(k):
			axis = append(axis, k)
		case k.In(desk.Work):
			work = append(work, k)
		case k.In(desk.Life), k.In(desk.Unsorted):
			life = append(life, k)
		default:
			continue // the audience has a page of its own
		}
		count[ringOf(k)]++
	}
	total := len(work) + len(life) + len(axis)
	middle := w / 2
	if split && total > fewLines {
		// More room for the side with more people. The other keeps enough for
		// somebody of the inner ring to stand beside the user.
		least := min(max(.22, 225/w), .5)
		middle = w * min(max(float32(len(life)+4)/float32(len(work)+len(life)+8), least), 1-least)
	}
	of := teamOf
	if circle == desk.Life {
		of = kind
	}
	right, left := teams(work, of), teams(life, kind)
	edge := float32(44)
	if slices.ContainsFunc(slices.Concat(right, left), func(x sector) bool { return x.team != "" }) {
		edge = 50 // the names of the teams
	}
	row, corner := map[string]float64{}, float32(90)
	if slices.ContainsFunc(life, func(k desk.Known) bool { return k.In(desk.Unsorted) }) {
		corner = 215
	}
	blank := func() chart {
		c := chart{w: w, h: h, cx: middle, cy: h/2 - 2, rx: max(w-middle-50, 60), lx: max(middle-50, 60), ry: max(h/2-edge, 60), split: split, corner: corner, paths: map[string][]pt{}, row: row, sub: sub, circle: circle}
		if foot > 0 {
			c.taken = append(c.taken, box{w/2 - foot, h - 52, w/2 + foot, h})
		}
		return c
	}
	var rings []int
	for _, n := range []int{1, 2, 3, 0} { // who is not counted stands outside
		if count[n] > 0 {
			rings = append(rings, n)
		}
	}
	for i, k := range closestFirst(slices.DeleteFunc(slices.Concat(work, life, axis), func(k desk.Known) bool { return ringOf(k) != 2 })) {
		row[k.ID] = (float64(i) + .5) / float64(count[2])
	}
	best, most := blank(), -1
	if total == 0 {
		return best
	}
	type size struct {
		r   float32
		sub bool
	}
	sizes := []size{{21, false}, {19, false}, {17, false}, {15, false}, {13, false}, {11, false}}
	if total <= fewLines {
		sizes = append([]size{{23, sub}, {23, false}}, sizes...)
	}
	type try struct {
		size
		rows int
		out  float64 // how much further out the first row is
	}
	var tries []try
	for _, z := range sizes {
		// With a name each takes about this much of the oval. Pictures that
		// could never fit are not tried, as that takes the longest.
		if z.r > 11 && float64(total)*float64(2*z.r+10)*float64(2*z.r+nameHigh+8) > .62*math.Pi*float64(w/2-50)*float64(h/2-edge) {
			continue
		}
		for rows := len(rings); rows <= len(rings)+4; rows++ {
			tries = append(tries, try{z, rows, 0})
			if rows == len(rings) {
				tries = append(tries, try{z, rows, .08}, try{z, rows, .16})
			}
		}
	}
	bestR := float32(0)
	for _, z := range tries {
		// Everybody has a place already, and larger.
		if best.left == 0 && most >= 0 && z.r < bestR {
			break
		}
		c := blank()
		if !c.orbits(rings, count, z.rows, z.r, z.out) {
			continue
		}
		for _, o := range c.rings {
			if text := name(o.n); text != "" {
				var b box
				// Beside the top where the rings are close together.
				for _, turn := range []float64{0, -.3, .3, -.6, .6, -.9, .9} {
					x, y := c.point(top+turn, float64(o.f))
					half := wideAt(text, 11)/2 + 7
					x = min(max(x, half+2), w-half-2)
					b = box{x - half, y - 9, x + half, y + 9}
					if !slices.ContainsFunc(c.taken, func(z box) bool { return b.hits(z, 2) }) {
						break
					}
				}
				c.captions = append(c.captions, sign{text, o.n, b})
				c.taken = append(c.taken, b)
			}
		}
		for _, k := range axis {
			c.between(k, z.r, z.sub)
		}
		if split {
			c.around(right, top+.12, top+math.Pi-.12, z.r, z.sub)
			c.around(left, top+math.Pi+.12, top+2*math.Pi-.12, z.r, z.sub)
		} else {
			c.around(right, top+.12, top+2*math.Pi-.12, z.r, z.sub)
		}
		c.r, c.sub = z.r, z.sub
		c.left = total - len(c.spots)
		score := 0
		for _, x := range c.spots {
			// Those the user talks to count for more than any number of others.
			score += 1000 * (4 - cmp.Or(ringOf(x.k), 3))
		}
		if score += int(z.r)*40 - c.strays*15 - z.rows; score > most {
			best, most, bestR = c, score, z.r
		}
	}
	best.crowd = total > fewLines
	return best
}

// lastOf is the day of the last talk with somebody, or nothing.
func lastOf(k desk.Known) string {
	if k.Talk == nil {
		return ""
	}
	return max(k.Talk.Last, k.Talk.Group)
}

// closestFirst sorts people: those the user talks to often, then by on how many
// days the two talked alone, the last month counting twice, and by when. A word
// in a group counts for less than any of that.
func closestFirst(people []desk.Known) []desk.Known {
	out := slices.Clone(people)
	of := func(k desk.Known) desk.Talk {
		if k.Talk == nil {
			return desk.Talk{Ring: 4}
		}
		return *k.Talk
	}
	slices.SortStableFunc(out, func(x, y desk.Known) int {
		a, b := of(x), of(y)
		return cmp.Or(cmp.Compare(cmp.Or(a.Ring, 4), cmp.Or(b.Ring, 4)), cmp.Compare(b.Days+b.Long, a.Days+a.Long), cmp.Compare(b.Last, a.Last), cmp.Compare(b.Group, a.Group))
	})
	return out
}

// room is about how many people such a window shows with pictures that can be
// told apart and names that can be read.
func room(w, h float32) int {
	const r = 13
	return max(12, int(.5*math.Pi*float64(max(w/2-50, 60))*float64(max(h/2-50, 60))/((2*r+10)*(2*r+nameHigh+8))))
}

// fit is the chart of those there is room for. How many are left out is told.
// foot is half as wide as what stands at the bottom, for so many left out.
func fit(people []desk.Known, circle desk.Circle, w, h float32, sub bool, foot func(left int) float32, name func(ring int) string, kind func(desk.Known) string) (chart, int) {
	people = without(people, circle)
	of := func(k desk.Known) string {
		if circle == desk.Life || circle == "" && !k.In(desk.Work) {
			return kind(k)
		}
		return teamOf(k)
	}
	all, n := closestFirst(people), min(len(people), room(w, h))
	for {
		c := plot(all[:n], circle, w, h, sub, foot(len(all)-n), name, kind)
		// Rather a few less than somebody missing whom the user is closer to.
		if c.left == 0 || n <= 12 {
			c.of, c.first, c.known = of, len(c.spots), make(map[string]place, len(all))
			for _, k := range all {
				c.known[k.ID] = c.placeOf(k)
			}
			return c, len(all) - n + c.left
		}
		n = max(12, n-max(c.left, 2))
	}
}

// without leaves the audience out of the graph of all: it has a page of its own.
func without(people []desk.Known, circle desk.Circle) []desk.Known {
	if circle != "" {
		return people
	}
	return slices.DeleteFunc(slices.Clone(people), func(k desk.Known) bool { return k.In(desk.Fans) && !k.In(desk.Work) && !k.In(desk.Life) })
}

func (c *chart) placeOf(k desk.Known) place {
	half := 0
	switch {
	case !c.split || both(k):
	case k.In(desk.Work):
		half = 1
	default:
		half = 2
	}
	return place{ringOf(k), half, c.of(k), k.Name}
}

// after is the chart for the people of now, in which everybody who can stays
// where they are and only who is new looks for a place. False: so much has
// changed that all should be placed anew.
func (c *chart) after(people []desk.Known) (chart, int, bool) {
	people = without(people, c.circle)
	if !c.crowd || len(people) <= fewLines {
		return chart{}, 0, false // a few are placed in no time, and look better so
	}
	n := *c
	n.spots, n.stands, n.index, n.paths, n.known = nil, nil, nil, map[string][]pt{}, make(map[string]place, len(people))
	is := make(map[string]desk.Known, len(people))
	for _, k := range people {
		is[k.ID], n.known[k.ID] = k, c.placeOf(k)
	}
	went := 0
	for _, x := range c.spots {
		k, ok := is[x.k.ID]
		if !ok || c.known[k.ID] != n.known[k.ID] {
			went++
			continue
		}
		x.k = k
		n.put(x)
	}
	came := 0
	for _, k := range closestFirst(people) {
		if _, ok := n.index[k.ID]; ok {
			continue
		}
		at := n.known[k.ID]
		if was, ok := c.known[k.ID]; ok && was == at && went == 0 {
			continue // there was no room before either
		}
		if n.join(k, at) {
			came++
		} else if at.ring == 1 {
			return chart{}, 0, false // whom the user talks to often is never missing
		}
	}
	if n.moved += went + came; n.moved*3 > n.first {
		return chart{}, 0, false
	}
	n.left = len(people) - len(n.spots)
	return n, n.left, true
}

// join finds a place for one more, beside those they belong to.
func (c *chart) join(k desk.Known, at place) bool {
	o := c.orbit(k)
	if len(o.at) == 0 {
		return false
	}
	had := len(c.spots)
	if c.split && at.half == 0 {
		c.between(k, c.r, c.sub)
		return len(c.spots) > had
	}
	const top = -math.Pi / 2
	from, to := top+.12, top+2*math.Pi-.12
	if at.half == 1 {
		to = top + math.Pi - .12
	} else if at.half == 2 {
		from = top + math.Pi + .12
	}
	sum, n := 0., 0.
	for _, x := range c.spots {
		if y := c.known[x.k.ID]; y.half == at.half && y.team == at.team {
			sum, n = sum+x.a, n+1
		}
	}
	angle := (from + to) / 2
	if n > 0 {
		angle = min(max(sum/n, from), to)
	}
	x, ok := c.close(k, angle, from, to, o, 0, c.r, c.sub)
	if ok {
		c.put(x)
	}
	return ok
}

// orbits gives every ring its rows: one each, and more where more people are.
// False: that many rows have no room.
func (c *chart) orbits(rings []int, count map[int]int, rows int, r float32, out float64) bool {
	n := len(rings)
	first, last := max(.3, float64(meR+2*(r+3)+nameHigh+6)/float64(c.ry)), .97
	switch {
	case rows == 1:
		first = .74
	case rows == 2:
		first = max(first, .52)
	}
	first = min(first+out, last)
	gap := 0.
	if rows > 1 {
		if gap = (last - first) / float64(rows-1); (rows > n || out > 0) && gap*float64(c.ry) < float64(2*r+nameHigh+5) {
			return false
		}
	}
	has := make([]int, n)
	for i := range has {
		has[i] = 1
	}
	for range rows - n {
		// Where it is tightest. Further out there is more room in a row.
		worst, at := 0., 0
		row := 0
		for i, k := range rings {
			mid := first + gap*(float64(row)+float64(has[i]-1)/2)
			if tight := float64(count[k]) / (mid * float64(has[i])); tight > worst {
				worst, at = tight, i
			}
			row += has[i]
		}
		has[at]++
	}
	row := 0
	for i, k := range rings {
		o := orbit{n: k}
		for range has[i] {
			o.at = append(o.at, first+gap*float64(row))
			row++
		}
		o.f = float32((o.at[0] + o.at[len(o.at)-1]) / 2)
		c.rings = append(c.rings, o)
	}
	return true
}

func (c *chart) orbit(k desk.Known) orbit {
	return find(c.rings, func(o orbit) bool { return o.n == ringOf(k) })
}

// between places somebody of both halves on the line between them.
func (c *chart) between(k desk.Known, r float32, sub bool) {
	for turn := 0.; turn < 1.2; turn += .06 {
		for _, f := range c.orbit(k).at {
			for _, a := range []float64{math.Pi/2 - turn, math.Pi/2 + turn, -math.Pi/2 + turn, -math.Pi/2 - turn} {
				if x := c.spot(k, a, f, r, sub); c.free(x) {
					c.put(x)
					return
				}
			}
		}
	}
}

// around gives every team a part of a half, as wide as its fullest ring needs,
// and the people of the team their places in it.
func (c *chart) around(list []sector, from, to float64, r float32, sub bool) {
	all := 0.
	need := make([]float64, len(list))
	for i, x := range list {
		in := map[int]int{}
		for _, k := range x.people {
			in[ringOf(k)]++
		}
		for _, o := range c.rings {
			need[i] = max(need[i], (float64(in[o.n])+.3)/(float64(o.f)*float64(len(o.at))))
		}
		all += need[i]
	}
	type stray struct {
		k  desk.Known
		at float64
	}
	var lost []stray
	at := from
	for i := range list {
		x := &list[i]
		x.from, x.to = at, at+(to-from)*need[i]/all
		at = x.to
		for _, o := range c.rings {
			mine := middleFirst(slices.DeleteFunc(slices.Clone(x.people), func(k desk.Known) bool { return ringOf(k) != o.n }))
			step := (x.to - x.from) / float64(max(1, len(mine)))
			for j, k := range mine {
				turn := j
				if at, ok := c.row[k.ID]; ok { // the closest further in
					turn = min(int(at*float64(len(o.at))), len(o.at)-1)
				}
				if s, ok := c.close(k, x.from+step*(float64(j)+.5), x.from, x.to, o, turn, r, sub); ok {
					c.put(s)
				} else {
					lost = append(lost, stray{k, (x.from + x.to) / 2})
				}
			}
		}
	}
	// Whoever has no room beside their team still stands on their own ring.
	missed := 0
	for _, x := range lost {
		if missed > 3 && r > 11 {
			break // smaller pictures it is
		}
		if s, ok := c.close(x.k, x.at, from, to, c.orbit(x.k), 0, r, sub); ok {
			c.put(s)
			c.strays++
		} else {
			missed++
		}
	}
	for _, x := range list {
		if x.team != "" {
			c.title(x)
		}
	}
}

// close is the free place on a ring that is the closest to an angle, and not
// outside of from and to. The rows take turns.
func (c *chart) close(k desk.Known, angle, from, to float64, o orbit, turn int, r float32, sub bool) (spot, bool) {
	for off := 0.; off <= to-from; off += .025 + off/12 {
		for i := range o.at {
			f := o.at[(turn+i)%len(o.at)]
			for _, a := range []float64{angle + off, angle - off} {
				if a < from || a > to {
					continue
				}
				if x := c.spot(k, a, f, r, sub); c.free(x) {
					return x, true
				} else if x.up = !x.up; off > .08 && c.free(x) {
					return x, true // the name on the other side
				}
				if off < .12 {
					continue
				}
				// A little beside the line before far away from the team.
				for _, by := range []float64{-aside, aside} {
					x := c.spot(k, a, f+by, r, sub)
					for range 2 {
						if c.free(x) {
							return x, true
						}
						x.up = !x.up
					}
				}
			}
		}
	}
	return spot{}, false
}

// title finds a place for the name of a team, as far out as there is one.
func (c *chart) title(x sector) {
	mid, half := (x.from+x.to)/2, wideAt(x.team, 11)/2+2
	for f := 1.2; f > .4; f -= .03 {
		for off := 0.; off <= (x.to-x.from)/2; off += .04 {
			for _, a := range []float64{mid + off, mid - off} {
				px, py := c.point(a, f)
				b := box{px - half, py - 8, px + half, py + 8}
				if b.x0 < 4 || b.y0 < 4 || b.x1 > c.w-4 || b.y1 > c.h-4 || c.split && (b.y0 < 34 && b.x1 > c.w-90 || math.Cos(mid) > 0 && b.x0 < c.cx+4 || math.Cos(mid) < 0 && (b.x1 > c.cx-4 || (b.x0 < c.corner && b.y0 < 34 || b.x0 < 90 && b.y1 > c.h-52))) {
					continue
				}
				if slices.ContainsFunc(c.taken, func(y box) bool { return b.hits(y, 3) }) || slices.ContainsFunc(c.stands, func(y stand) bool { return b.hits(y.disc, 3) || b.hits(y.label, 2) }) {
					continue
				}
				c.captions = append(c.captions, sign{text: x.team, box: b})
				c.taken = append(c.taken, b)
				return
			}
		}
	}
}

// path is the line from one to another, by their IDs; the user is "me". It goes
// past everybody else and past every name. Nil: there is none.
func (c *chart) path(from, to string) []pt {
	if from != "me" && to == "me" {
		at := slices.Clone(c.path(to, from))
		slices.Reverse(at)
		return at
	}
	key := from + ">" + to
	if at, ok := c.paths[key]; ok {
		return at
	}
	index := func(id string) int {
		if i, ok := c.index[id]; ok {
			return i
		}
		return -1
	}
	a, ai := spot{x: c.cx, y: c.cy, r: meR}, -1
	if from != "me" {
		if ai = index(from); ai < 0 {
			return nil
		}
		a = c.spots[ai]
	}
	bi := index(to)
	if bi < 0 {
		return nil
	}
	at := c.route(a, c.spots[bi], ai, bi)
	c.paths[key] = at
	return at
}

// route is a straight line where nobody is in the way, or else the flattest
// bow that passes everybody. Nil: there is none.
func (c *chart) route(a, b spot, ai, bi int) []pt {
	dx, dy := b.x-a.x, b.y-a.y
	long := float32(math.Hypot(float64(dx), float64(dy)))
	if long < 1 {
		return nil
	}
	nx, ny := -dy/long, dx/long
	parts := max(36, int(long/4)) // close enough for the ends to touch
	bow := func(off, lean float32) []pt {
		mx, my := a.x+dx*lean+nx*off, a.y+dy*lean+ny*off
		var out []pt
		for i := range parts + 1 {
			t := float32(i) / float32(parts)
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
	if slices.ContainsFunc(c.taken, func(b box) bool { return p.x > b.x0-1 && p.x < b.x1+1 && p.y > b.y0-1 && p.y < b.y1+1 }) {
		return false
	}
	for i := range c.stands {
		x := &c.stands[i]
		dx, dy := p.x-x.x, p.y-x.y
		if near := x.r + gap; i != ai && i != bi && dx*dx+dy*dy < near*near {
			return false
		}
		if l := &x.label; p.x > l.x0-gap/2 && p.x < l.x1+gap/2 && p.y > l.y0-gap/2 && p.y < l.y1+gap/2 {
			return false
		}
	}
	return true
}
