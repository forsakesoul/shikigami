package view

import (
	"fmt"
	"math"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// inside is the circle a person is drawn in.
func inside(k desk.Known, c desk.Circle) desk.Circle {
	if c != "" {
		return c
	}
	for _, x := range sorts {
		if k.In(x) {
			return x
		}
	}
	return desk.Work
}

// role is somebody in a word: their title, or what they are to the user.
func (w *webbing) role(k desk.Known, c desk.Circle) string {
	for _, x := range k.Sides {
		if x.Circle != c {
			continue
		}
		for _, what := range []string{"title", "relation"} {
			if p := x.Of(what); p.Text != "" {
				return p.Text
			}
		}
	}
	return ""
}

// here are the people of the circle that shows, whatever is looked for.
func (w *webbing) here() []desk.Known {
	c := w.in()
	return slices.DeleteFunc(slices.Clone(w.web().People), func(k desk.Known) bool { return !k.In(c) })
}

// staying are the people without those who left the company. Who is also a
// friend stays as that.
func staying(people []desk.Known) (out []desk.Known) {
	for _, k := range people {
		if k.Left != "" {
			k.Sides = slices.DeleteFunc(slices.Clone(k.Sides), func(x desk.Side) bool { return x.Circle == desk.Work })
			if len(k.Sides) == 0 {
				continue
			}
		}
		out = append(out, k)
	}
	return out
}

// drawable are those the graph shows.
func (w *webbing) drawable() []desk.Known {
	c := w.in()
	return slices.DeleteFunc(staying(w.here()), func(k desk.Known) bool { return !k.In(c) || k.Seldom })
}

// hardly counts those of the circle who are hardly known: they are in the list.
func (w *webbing) hardly() (n int) {
	for _, k := range w.here() {
		if k.Seldom {
			n++
		}
	}
	return n
}

// unsorted counts those who are in no circle yet.
func (w *webbing) unsorted() (n int) {
	for _, k := range w.web().People {
		if k.In(desk.Unsorted) {
			n++
		}
	}
	return n
}

// toSort opens the list at those.
func (w *webbing) toSort() {
	w.circle.Set(0)
	w.toUnsorted = true
	w.peopleTab.Set(1)
}

// undrawn is what shows where the graph has nobody, and the list has.
func (w *webbing) undrawn(none func()) {
	type rest struct {
		life bool
		n    int
	}
	ui.DynamicOn(func() rest {
		if w.in() == desk.Life {
			return rest{true, w.unsorted()}
		}
		return rest{false, w.hardly()}
	}, func(x rest) {
		switch {
		case x.n == 0:
			none()
		case x.life:
			nothing(icons.Users, w.T.Hide.NoLife, "", func() { button(w.T.Hide.UnsortedN(x.n), nil, plain, w.toSort) })
		default:
			nothing(icons.Users, w.T.Hide.Seldom, "", func() { button(w.T.Net.More(x.n), nil, plain, func() { w.peopleTab.Set(1) }) })
		}
	})
}

// leavers counts who left the company among those of the circle.
func (w *webbing) leavers() (n int) {
	if c := w.in(); c != "" && c != desk.Work {
		return 0
	}
	for _, k := range w.web().People {
		if k.Left != "" {
			n++
		}
	}
	return n
}

func (w *webbing) graph() {
	area := ui.Box().Style(s.Position(s.Relative), s.Grow(1), s.MinHeight(0), s.Width(s.Fill), s.Overflow(s.Clip))
	size := area.Size()
	area.Children(func() {
		// Drawn anew when somebody comes, goes or changes, and with the window.
		ui.DynamicOn(func() string {
			z := size.Get()
			if z.Width < 1 {
				return ""
			}
			var b strings.Builder
			fmt.Fprint(&b, int(z.Width)/4*4, " ", int(z.Height)/4*4, " ", w.in(), w.web().Counted, w.web().Hidden, desk.Side{Parts: w.web().Me}.Of("boss").To, w.leavers(), " ", w.hardly(), " ", w.unsorted(), ";")
			for _, k := range w.drawable() {
				fmt.Fprint(&b, k.ID, k.Name, ringOf(k), lastOf(k), teamOf(k), k.Lead, k.In(desk.Work), k.In(desk.Life), k.In(desk.Fans), k.In(desk.Unsorted), k.Rooms, w.role(k, w.in()), kindOf(k), ";")
				for _, x := range k.Sides {
					p := x.Of("boss")
					fmt.Fprint(&b, x.Key, p.To, p.Sure, ";")
				}
			}
			return b.String()
		}, func(key string) {
			if key != "" {
				z := ui.Untrack(size.Get)
				w.drawn(z.Width, z.Height)
			}
		})
	})
}

// upInk is for who reports to whom, apart from who talks to whom.
var upInk = s.LightDark(s.Hex("#b3651b"), s.Hex("#eba95f"))

// roomInk is for who is in the same group.
var roomInk = s.LightDark(s.Hex("#7a5bb5"), s.Hex("#b9a3e3"))

func (w *webbing) drawn(width, height float32) {
	circle := ui.Untrack(w.in)
	people := ui.Untrack(w.drawable)
	n := ui.Untrack(w.web)
	note := w.uncounted(n)
	if circle == desk.Fans {
		note = ""
	}
	n.Hidden += ui.Untrack(w.hardly)
	loose, sort := ui.Untrack(w.unsorted), ""
	if circle == desk.Life && loose > 0 {
		sort = w.T.Hide.UnsortedN(loose)
	}
	pills := func(left int) (out []string) {
		if note != "" {
			out = append(out, note)
		}
		if left > 0 {
			out = append(out, w.T.Net.More(left))
		}
		if sort != "" {
			out = append(out, sort)
		}
		return out
	}
	c, left := fit(people, circle, width, height, circle != "" && len(people) <= fewLines, func(left int) (half float32) {
		for _, x := range pills(left + n.Hidden) {
			half += wideAt(x, 13)/2 + 22
		}
		return half
	}, func(ring int) string {
		if circle == desk.Fans {
			return ""
		}
		return w.ringName(ring, n)
	}, func(k desk.Known) string {
		if k.In(desk.Unsorted) {
			return w.T.Hide.Unsorted
		}
		return w.T.Net.Relates[kindOf(k)]
	})
	side, half := desk.Life, w.T.Net.Life
	if slices.ContainsFunc(people, func(k desk.Known) bool { return k.In(desk.Unsorted) }) {
		if side, half = desk.Unsorted, w.T.Hide.Unsorted; slices.ContainsFunc(people, func(k desk.Known) bool { return k.In(desk.Life) }) {
			half = w.T.Hide.Beside
		}
	}
	up := tied(n.People, n.Me)
	at := map[string]int{}
	for i, x := range c.spots {
		at[x.k.ID] = i
	}
	over := ui.NewSignal("")
	focus := func() string {
		if id := w.chosen.Get(); id != "" {
			if _, ok := at[id]; ok {
				return id
			}
		}
		return ""
	}
	kin := map[string]map[string]bool{}
	near := func(id, f string) bool {
		if kin[f] == nil {
			kin[f] = up.kin(f)
			_, in := mates(people, f)
			for _, l := range in {
				for _, x := range l {
					kin[f][x] = true
				}
			}
		}
		return kin[f][id]
	}
	bright := func(id string) bool {
		if w.query.Get() != "" {
			return w.found(c.spots[at[id]].k)
		}
		f, h := focus(), over.Get()
		return f == "" || near(id, f) || h != "" && near(id, h)
	}

	ground := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill))
	ground.Draw(func(p *ui.Painter, r ui.Rect) {
		if c.split {
			p.Fill(ui.Rect{X: r.X, Y: r.Y, W: c.cx, H: r.H}, circleGround[side], 0)
			p.Fill(ui.Rect{X: r.X + c.cx, Y: r.Y, W: r.W - c.cx, H: r.H}, circleGround[desk.Work], 0)
		} else {
			p.Fill(r, circleGround[circle], 0)
		}
		round := func(path *ui.Path, f float64) *ui.Path {
			for i := range 121 {
				if x, y := c.point(2*math.Pi*float64(i)/120, f); i == 0 {
					path.MoveTo(r.X+x, r.Y+y)
				} else {
					path.LineTo(r.X+x, r.Y+y)
				}
			}
			return path.Close()
		}
		for _, o := range c.rings {
			if len(o.at) == 1 {
				p.StrokePath(round(&ui.Path{}, o.at[0]), 1, orbitInk)
				continue
			}
			// Several rows are one ring: a band with all of them on it.
			band := round(round(&ui.Path{}, o.at[0]), o.at[len(o.at)-1]).FillRule(ui.EvenOdd)
			p.FillPath(band, orbitInk.Alpha(.38))
			p.StrokePath(round(round(&ui.Path{}, o.at[0]), o.at[len(o.at)-1]), 1, orbitInk)
		}
		f, h := ui.Untrack(focus), over.Peek()
		if w.query.Peek() != "" {
			f = ""
		}
		draw := func(l []pt, thick float32, ink s.Color, dashed, arrow bool) {
			if len(l) < 2 {
				return
			}
			path := (&ui.Path{}).MoveTo(r.X+l[0].x, r.Y+l[0].y)
			for _, q := range l[1:] {
				path.LineTo(r.X+q.x, r.Y+q.y)
			}
			if dashed {
				path.Dash(0, 5, 5)
			}
			p.StrokePath(path, thick, ink)
			if arrow {
				p.FillPath(arrowhead(l, r, 7+thick), ink)
			}
		}
		chat := func(x spot, hot bool) {
			ink, thick := circleInk[inside(x.k, circle)].ink, float32(1.5)
			if hot {
				thick = 2.5
			} else if f != "" || w.query.Peek() != "" {
				ink = ink.Alpha(.25)
			}
			draw(c.path("me", x.k.ID), thick, ink, false, false)
		}
		// Only who talked with the user has a line to them.
		for _, x := range c.spots {
			if n := ringOf(x.k); !c.crowd && (n == 1 || n == 2) && x.k.ID != f && x.k.ID != h {
				chat(x, false)
			}
		}
		done := map[tie]bool{}
		for _, id := range []string{f, h} {
			i, ok := at[id]
			if !ok {
				continue
			}
			if n := ringOf(c.spots[i].k); n == 1 || n == 2 {
				chat(c.spots[i], true)
			}
			// Those of one group belong together, whoever they report to.
			_, in := mates(people, id)
			for _, l := range in {
				for _, x := range l {
					draw(c.path(id, x), 1.5, roomInk, false, false)
				}
			}
			for _, l := range []struct {
				of    []tie
				thick float32
			}{{up.above(id), 2.5}, {up.shared(id), 2.5}, {up.under(id), 1.3}} {
				for _, x := range l.of {
					if !done[x] {
						done[x] = true
						draw(c.path(x.from, x.to), l.thick, upInk, !x.sure, true)
					}
				}
			}
		}
	})
	ui.Watch(func() string { return w.chosen.Get() + "|" + over.Get() + "|" + w.query.Get() }, func(string, string) { ground.Repaint() })

	for _, x := range c.captions {
		b := ui.Text(x.text).Style(s.Position(s.Absolute), s.Left(x.box.x0), s.Top(x.box.y0), s.Width(x.box.x1-x.box.x0), s.FontSize(11), s.LineHeight(1.5), s.TextAlign(s.Center), s.TextColor(s.Palette.TextMuted), s.NoWrap(true))
		if x.ring > 0 {
			b.Style(s.Radius(9), s.Background(paper), s.FontWeight(s.Semibold))
		}
	}
	if l := pills(left + n.Hidden); len(l) > 0 {
		const wide = 320
		ui.Row().Style(s.Position(s.Absolute), s.Left(width/2-wide), s.Width(2*wide), s.Bottom(14), s.Gap(8), s.Justify(s.Center)).Children(func() {
			for _, x := range l {
				do := func() { w.peopleTab.Set(1) }
				if x == note {
					do = w.toLearning
				} else if x == sort {
					do = w.toSort
				}
				ui.ButtonBase().Label(x).OnClick(do).Style(s.Height(34), s.Padding(0, 16), s.Radius(17), s.Background(quiet), s.NoShrink(true)).Children(func() {
					ui.Text(x).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.TextColor(s.Palette.TextMuted), s.NoWrap(true))
				})
			}
		})
	}
	if n := ui.Untrack(w.leavers); n > 0 {
		text := w.T.Net.LeftN(n)
		ui.ButtonBase().Label(text).OnClick(func() {
			w.toLeft = true
			w.peopleTab.Set(1)
		}).Style(s.Position(s.Absolute), s.Right(14), s.Bottom(14), s.Height(34), s.Padding(0, 16), s.Radius(17), s.Background(goneTone.tint)).Children(func() {
			ui.Text(text).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.TextColor(goneTone.ink), s.NoWrap(true))
		})
	}
	place := func(x, y float32) s.Attr { return s.Of(s.Position(s.Absolute), s.Left(x), s.Top(y)) }
	if c.split {
		zone := func(c desk.Circle, name string, side s.Attr) {
			ui.Text(name).Style(s.Position(s.Absolute), side, s.Top(10), s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(circleInk[c].ink), s.NoWrap(true))
		}
		zone(side, half, s.Left(20))
		zone(desk.Work, w.circleName(desk.Work), s.Right(20))
		if n := ui.Untrack(w.followers); n > 0 {
			ui.ButtonBase().Label(w.T.Net.Followers(n)).OnClick(func() { w.circle.Set(3) }).
				Style(s.Position(s.Absolute), s.Left(14), s.Bottom(14), s.Height(34), s.Padding(0, 16), s.Radius(17), s.Background(circleInk[desk.Fans].tint)).Children(func() {
				ui.Text(w.T.Net.Followers(n)).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.TextColor(circleInk[desk.Fans].ink), s.NoWrap(true))
			})
		}
	}
	ui.ButtonBase().Label(w.T.Net.Me).OnClick(func() { w.choose("") }).Style(place(c.cx-meR-3, c.cy-meR-3), s.Radius(meR+3), s.Padding(3), s.Background(paper)).
		Children(func() { w.portrait("me", w.T.Net.Me, false, meR*2) })
	for _, x := range c.spots {
		w.node(x, circle, func() bool { return bright(x.k.ID) }, over)
	}
	// The name of the group stands on the line to the first of them.
	ui.DynamicOn(focus, func(id string) {
		rooms, in := mates(people, id)
		var taken []box
		for _, r := range rooms {
			if len(in[r.Chat]) == 0 || r.Name == "" {
				continue
			}
			var at box
			free := false
			for _, to := range in[r.Chat] {
				if at, free = c.roomAt(c.path(id, to), min(120, wideAt(r.Name, 11)+14), taken); free {
					break
				}
			}
			// No name is better than one on somebody's face.
			if !free {
				continue
			}
			taken = append(taken, at)
			ui.Text(r.Name).Style(place(at.x0, at.y0), s.Width(at.x1-at.x0), s.TextAlign(s.Center), s.FontSize(11), s.LineHeight(1.5), s.Radius(9), s.Background(paper), s.TextColor(roomInk), oneLine)
		}
	})
}

// roomAt is where a name so wide stands on a line without covering a picture or
// a name, as close to the middle of the line as there is room.
func (c *chart) roomAt(l []pt, width float32, taken []box) (box, bool) {
	if len(l) < 2 {
		return box{}, false
	}
	// The points of a straight line are only its ends.
	if len(l) == 2 {
		a, b := l[0], l[1]
		l = nil
		for i := range 41 {
			t := float32(i) / 40
			l = append(l, pt{a.x + (b.x-a.x)*t, a.y + (b.y-a.y)*t})
		}
	}
	free := func(b box) bool {
		if b.hits(box{c.cx - meR - 3, c.cy - meR - 3, c.cx + meR + 3, c.cy + meR + 3}, 1) {
			return false
		}
		for _, x := range c.spots {
			high := float32(nameHigh)
			if x.sub {
				high += subHigh
			}
			face := box{x.x - x.r - 3, x.y - x.r - 3, x.x + x.r + 3, x.y + x.r + 3}
			name := box{x.x - wide(x.k.Name)/2, face.y1, x.x + wide(x.k.Name)/2, face.y1 + high}
			if x.up {
				name.y0, name.y1 = face.y0-high, face.y0
			}
			if b.hits(face, 1) || b.hits(name, 0) {
				return false
			}
		}
		return !slices.ContainsFunc(taken, func(x box) bool { return b.hits(x, 2) }) &&
			!slices.ContainsFunc(c.captions, func(x sign) bool { return b.hits(x.box, 0) })
	}
	mid := len(l) / 2
	for off := range mid + 1 {
		for _, i := range []int{mid + off, mid - off} {
			if i < 0 || i >= len(l) {
				continue
			}
			if b := (box{l[i].x - width/2, l[i].y - 9, l[i].x + width/2, l[i].y + 9}); free(b) {
				return b, true
			}
		}
	}
	return box{}, false
}

// node is somebody in the graph: the picture, and the name on the side that is
// away from the middle.
func (w *webbing) node(x spot, circle desk.Circle, bright func() bool, over *ui.Signal[string]) {
	id, in := x.k.ID, inside(x.k, circle)
	high := float32(nameHigh)
	role := ui.Untrack(func() string { return w.role(x.k, in) })
	if x.sub {
		high += subHigh
	}
	top := x.y - x.r - 3
	if x.up {
		top -= high
	}
	// No wider than it looks: a neighbour close by takes its own clicks.
	side := max(wide(x.k.Name), x.r*2+6)
	if x.sub {
		side = max(side, labelWide)
	}
	b := ui.ButtonBase().Label(x.k.Name).Tooltip(dotted(role, ui.Untrack(func() string { return w.terms(x.k) }))).
		OnClick(func() { w.choose(id) }).
		OnHover(func(in bool) {
			if in {
				over.Set(id)
			} else if over.Peek() == id {
				over.Set("")
			}
		}).
		Style(s.Position(s.Absolute), s.Left(x.x-side/2), s.Top(top), s.Width(side), s.Direction(s.Vertical), s.Align(s.Center), s.Opacity(func() float32 {
			if bright() {
				return 1
			}
			return .3
		}), ui.Animate(&ui.Transition{Opacity: true, Animation: ui.Animation{Duration: 160e6}}))
	picture := func() {
		ui.Box().Style(s.Radius(x.r+3), s.Padding(3), s.NoShrink(true), s.Background(func() s.Color {
			if w.chosen.Get() == id {
				return circleInk[in].ink
			}
			return paper
		})).Children(func() { w.portrait(id, x.k.Name, false, x.r*2) })
	}
	words := func() {
		weight, points := s.Weight(s.Semibold), float32(12.5)
		if ringOf(x.k) == 3 {
			weight, points = 400, 12
		}
		ui.Column().Style(s.Height(high), s.Width(s.Fill), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Text(x.k.Name).Style(s.FontSize(points), s.FontWeight(weight), s.LineHeight(1.3), s.MaxWidth(s.Fill), oneLine)
			if x.sub && role != x.k.Name {
				ui.Text(role).Style(s.FontSize(11), s.LineHeight(1.25), s.TextColor(s.Palette.TextMuted), s.MaxWidth(s.Fill), oneLine)
			}
		})
	}
	b.Children(func() {
		if x.up {
			words()
			picture()
		} else {
			picture()
			words()
		}
	})
}

// followers are those of the audience who come often enough to be listed.
func (w *webbing) followers() (n int) {
	for _, k := range w.web().People {
		if k.In(desk.Fans) {
			n++
		}
	}
	return n
}

// arrowhead is the head of an arrow at the end of a line.
func arrowhead(l []pt, r ui.Rect, size float32) *ui.Path {
	tip, back := l[len(l)-1], l[0]
	for i := len(l) - 2; i >= 0; i-- {
		if back = l[i]; math.Hypot(float64(tip.x-back.x), float64(tip.y-back.y)) >= float64(size) {
			break
		}
	}
	long := float32(math.Hypot(float64(tip.x-back.x), float64(tip.y-back.y)))
	if long < .1 {
		return &ui.Path{}
	}
	dx, dy := (tip.x-back.x)/long, (tip.y-back.y)/long
	bx, by := tip.x-dx*size, tip.y-dy*size
	return (&ui.Path{}).MoveTo(r.X+tip.x, r.Y+tip.y).LineTo(r.X+bx-dy*size*.5, r.Y+by+dx*size*.5).LineTo(r.X+bx+dy*size*.5, r.Y+by-dx*size*.5).Close()
}
