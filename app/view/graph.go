package view

import (
	"fmt"
	"math"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// inside is the circle a person is drawn in.
func inside(k desk.Known, c desk.Circle) desk.Circle {
	if c != "" {
		return c
	}
	for _, x := range circles[1:] {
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
			fmt.Fprint(&b, int(z.Width)/4*4, " ", int(z.Height)/4*4, " ", w.in(), ";")
			for _, k := range w.here() {
				fmt.Fprint(&b, k.ID, k.Name, k.Degree, k.Via, k.In(desk.Work), k.In(desk.Life), k.In(desk.Fans), w.role(k, w.in()), ";")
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

func (w *webbing) drawn(width, height float32) {
	circle := ui.Untrack(w.in)
	people := ui.Untrack(w.here)
	c := plot(people, circle, width, height, circle != "" && len(people) <= fewLines)
	at := map[string]int{}
	for i, x := range c.spots {
		at[x.k.ID] = i
	}
	over := ui.NewSignal("")
	near := func(a, b string) bool { return a == b || c.spots[at[a]].k.Via == b || c.spots[at[b]].k.Via == a }
	focus := func() string {
		if id := w.chosen.Get(); id != "" {
			if _, ok := at[id]; ok {
				return id
			}
		}
		return ""
	}
	bright := func(id string) bool {
		if w.query.Get() != "" {
			return w.found(c.spots[at[id]].k)
		}
		f := focus()
		return f == "" || near(id, f)
	}

	ground := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill))
	ground.Draw(func(p *ui.Painter, r ui.Rect) {
		if c.split {
			p.Fill(ui.Rect{X: r.X, Y: r.Y, W: c.cx, H: r.H}, circleGround[desk.Life], 0)
			p.Fill(ui.Rect{X: r.X + c.cx, Y: r.Y, W: r.W - c.cx, H: r.H}, circleGround[desk.Work], 0)
		} else {
			p.Fill(r, circleGround[circle], 0)
		}
		for _, f := range c.rings {
			orbit := &ui.Path{}
			for i := range 121 {
				if x, y := c.point(2*math.Pi*float64(i)/120, float64(f)); i == 0 {
					orbit.MoveTo(r.X+x, r.Y+y)
				} else {
					orbit.LineTo(r.X+x, r.Y+y)
				}
			}
			p.StrokePath(orbit, 1, orbitInk)
		}
		f, h := ui.Untrack(focus), over.Peek()
		if w.query.Peek() != "" {
			f = ""
		}
		for i, x := range c.spots {
			id := x.k.ID
			hot := f != "" && near(id, f) && (id == f || x.k.Via == f || c.spots[at[f]].k.Via == id) || h != "" && (id == h || x.k.Via == h)
			if c.crowd && !hot {
				continue
			}
			c.connect(i)
			l := find(c.lines, func(l strand) bool { return l.to == id })
			if len(l.at) == 0 {
				continue
			}
			path := (&ui.Path{}).MoveTo(r.X+l.at[0].x, r.Y+l.at[0].y)
			for _, q := range l.at[1:] {
				path.LineTo(r.X+q.x, r.Y+q.y)
			}
			if x.k.Degree != 1 {
				path.Dash(0, 5, 5)
			}
			ink, thick := circleInk[inside(x.k, circle)].ink, float32(1.5)
			if hot {
				thick = 2.5
			} else if f != "" || w.query.Peek() != "" {
				ink = ink.Alpha(.25)
			}
			p.StrokePath(path, thick, ink)
		}
	})
	ui.Watch(func() string { return w.chosen.Get() + "|" + over.Get() + "|" + w.query.Get() }, func(string, string) { ground.Repaint() })

	place := func(x, y float32) s.Attr { return s.Of(s.Position(s.Absolute), s.Left(x), s.Top(y)) }
	if c.split {
		zone := func(c desk.Circle, side s.Attr) {
			ui.Text(w.circleName(c)).Style(s.Position(s.Absolute), side, s.Top(10), s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(circleInk[c].ink), s.NoWrap(true))
		}
		zone(desk.Life, s.Left(20))
		zone(desk.Work, s.Right(20))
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
	w.unseen.Set(c.left)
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
	side := max(labelWide, x.r*2+6)
	b := ui.ButtonBase().Label(x.k.Name).Tooltip(dotted(role, ui.Untrack(func() string { return w.degree(x.k) }))).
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
		if x.k.Degree != 1 {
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
