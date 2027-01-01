package view

import (
	"fmt"
	"slices"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// running tells of a matter that is not done, and over of one that is.
func running(x desk.Mote) bool {
	return x.Kind == "matter" && x.State != "" && x.State != "done"
}
func over(x desk.Mote) bool { return x.Kind == "matter" && x.State == "done" }

func runningFirst(l []desk.Mote) []desk.Mote {
	return slices.SortedStableFunc(slices.Values(l), func(a, b desk.Mote) int {
		at := func(x desk.Mote) int {
			if running(x) {
				return 0
			} else if over(x) {
				return 2
			}
			return 1
		}
		return at(a) - at(b)
	})
}

// markOf is the icon and colours of something on the map: a kind each, and a
// matter by where it stands.
func markOf(x desk.Mote) (*ui.SVG, tone) {
	switch {
	case running(x) && x.Waits != "":
		return icons.Hourglass, toneWait
	case running(x):
		return icons.Clock, toneAccent
	case over(x):
		return icons.Check, toneQuiet
	case x.Kind == "matter":
		return icons.CircleCheck, toneQuiet
	}
	return spotIcons[x.Kind], spotInks[x.Kind]
}

// markedSpot is one of those around the middle. What still runs stands out, and
// what is done steps back.
func (m *Model) markedSpot(b ui.Element, x desk.Mote, ring int, h float32) {
	icon, look := markOf(x)
	points, weight, ink := float32(12.5), s.Weight(s.Medium), s.Color(s.Palette.Text)
	if ring == 2 {
		points, weight, ink = 12, 400, softInk
	}
	b.Style(s.Direction(s.Horizontal), s.Gap(7), s.Padding(0, 12, 0, 6), s.Radius(h/2), s.Background(paper), s.BorderWidth(1), s.BorderColor(hairline))
	if x.Kind == "matter" {
		b.Style(s.Radius(10))
		switch {
		case running(x):
			weight, ink = s.Semibold, s.Palette.Text
			b.Style(s.BorderWidth(1.5), s.BorderColor(look.ink), s.Shadow(s.BoxShadow{Y: 2, Blur: 6, Color: s.RGBA(15, 23, 42, 0.10)}))
		case over(x):
			weight, ink = 400, softInk
		default:
			b.Style(s.BorderColor(s.LightDark(s.Hex("#d5dae2"), s.Hex("#454952"))))
		}
	}
	b.Children(func() {
		glyph(icon, look, 22)
		ui.Column().Style(s.MinWidth(0)).Children(func() {
			ui.Text(x.Name).Style(s.FontSize(points), s.FontWeight(weight), s.TextColor(ink), oneLine, s.MinWidth(0))
			if running(x) && x.Waits != "" {
				ui.Text(m.waitsFor(x.Waits)).Style(s.FontSize(11), s.TextColor(look.ink), oneLine)
			}
		})
	})
}

// sieves are the kinds that can be shown alone, as words.Memory.Sieves has them.
var sieves = [5]func(desk.Mote) bool{
	func(desk.Mote) bool { return true },
	running,
	func(x desk.Mote) bool { return x.Kind == "matter" },
	func(x desk.Mote) bool { return x.Kind == "person" },
	func(x desk.Mote) bool { return x.Kind == "chat" || x.Kind == "session" },
}

// spread is everything there is around the middle. Where the map opens, those
// further out count too, as only matters are near.
func spread(a desk.Around) []desk.Mote {
	all := slices.Concat(a.Near, a.Rest)
	if a.Centre != nil && a.Centre.Ref == "" {
		for _, x := range a.Far {
			x.Of, x.Tie = nil, desk.Bond{Why: "recent"}
			all = append(all, x)
		}
	}
	return all
}

// sifted is the map with one kind only.
func sifted(a desk.Around, only int) desk.Around {
	if only == 0 || a.Centre == nil {
		return a
	}
	const most = 8
	out := desk.Around{Centre: a.Centre}
	for _, x := range spread(a) {
		switch {
		case !sieves[only](x):
		case len(out.Near) < most:
			out.Near = append(out.Near, x)
		default:
			out.Rest = append(out.Rest, x)
		}
	}
	out.More = len(out.Rest)
	return out
}

func (m *Model) shownMap() desk.Around { return sifted(m.memo.Get().Map, m.only.Get()) }

// sifting is the choices that leave something and take something away. There
// are none on a map that is small anyway.
func (m *Model) sifting() []int {
	all := spread(m.memo.Get().Map)
	if len(all) < 5 {
		return nil
	}
	out := []int{0}
	for i, of := range sieves[1:] {
		n := 0
		for _, x := range all {
			if of(x) {
				n++
			}
		}
		if n > 0 && n < len(all) {
			out = append(out, i+1)
		}
	}
	if len(out) == 1 {
		return nil
	}
	return out
}

// sieveWide is how much the choice takes beside the way. In a narrow window it
// is one button that opens.
func (m *Model) sieveWide(width float32) float32 {
	if width < 680 {
		return 150
	}
	all := float32(6)
	for _, x := range m.T.Memory.Sieves {
		all += wideAt(x, 12) + 26
	}
	return all
}

func (m *Model) sieve(width float32) {
	t := m.T.Memory
	ui.DynamicOn(func() string { return fmt.Sprint(m.sifting()) }, func(string) {
		of := ui.Untrack(m.sifting)
		if len(of) == 0 {
			return
		}
		if width < 680 {
			ui.Box().Style(s.Position(s.Absolute), s.Right(12), s.Top(8)).Children(func() {
				at := ui.NewSignal(fmt.Sprint(m.only.Peek()))
				ui.Watch(m.only.Get, func(i, _ int) { at.Set(fmt.Sprint(i)) })
				var names []string
				for _, i := range of {
					names = append(names, fmt.Sprint(i))
				}
				place := func(x string) int { i, _ := strconv.Atoi(x); return i }
				ui.SelectNamed(at, names, func(x string) string { return t.Sieves[place(x)] }).Label(t.Sieve).Style(s.Width(140)).OnChange(func() { m.only.Set(place(at.Peek())) })
			})
			return
		}
		ui.Row().Style(s.Position(s.Absolute), s.Right(14), s.Top(10), s.Gap(2), s.Padding(3), s.Radius(15), s.Background(quiet)).Children(func() {
			for _, i := range of {
				ui.DynamicOn(func() bool { return m.only.Get() == i }, func(on bool) {
					ui.ButtonBase().Label(t.Sieve+" "+t.Sieves[i]).OnClick(func() { m.only.Set(i) }).Style(s.Height(24), s.Padding(0, 10), s.Radius(12), s.Align(s.Center), s.When(on, s.Background(paper))).Children(func() {
						ui.Text(t.Sieves[i]).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.Palette.TextMuted), s.When(on, s.TextColor(s.Palette.Text)), s.NoWrap(true))
					})
				})
			}
		})
	})
}

// dealings is what there was with somebody. Map has no middle where shikigami is
// too old to know it, or knows of nothing.
type dealings struct {
	desk.Things
	Read bool
	Map  desk.Around
}

// undrawn are the matters that the small map has no room for.
func (x dealings) undrawn() []desk.Thing {
	on, _, _ := smallSpots(x.Map)
	return slices.DeleteFunc(slices.Clone(x.Matters), func(t desk.Thing) bool {
		return slices.ContainsFunc(on, func(y smallSpot) bool { return y.Kind == "matter" && y.Ref == t.ID })
	})
}

const smallWide = 300

// smallSpot is one on the small map, by its middle.
type smallSpot struct {
	desk.Mote
	x, y float32
}

// smallSpots are the closest: matters above, those that still run first, people
// at the sides, and below a chat, a session or whatever else there is. Whoever
// was in one of those matters counts too. The middle is at mid.
func smallSpots(a desk.Around) (out []smallSpot, mid, high float32) {
	var matters, people, others []desk.Mote
	sort := func(l []desk.Mote, far bool) {
		for _, x := range l {
			switch x.Kind {
			case "matter":
				if !far {
					matters = append(matters, x)
				}
			case "person":
				people = append(people, x)
			case "chat", "session", "date", "note":
				others = append(others, x)
			}
		}
	}
	sort(runningFirst(slices.Concat(a.Near, a.Rest)), false)
	sort(a.Far, true)
	above := min(2, len(matters))
	others = append(others, matters[above:]...)
	people, others = people[:min(2, len(people))], others[:min(2, len(others))]
	switch mid, high = 98, 196; {
	case len(others) == 0 && len(people) == 0:
		mid, high = 90, 130
	case len(others) == 0:
		mid, high = 94, 140
	}
	row := func(l []desk.Mote, y float32) {
		for i, x := range l {
			at := float32(smallWide / 2)
			if len(l) == 2 {
				at = []float32{76, smallWide - 76}[i]
			}
			out = append(out, smallSpot{x, at, y})
		}
	}
	row(matters[:above], 28)
	row(others, high-26)
	for i, x := range people {
		out = append(out, smallSpot{x, []float32{34, smallWide - 34}[i], mid})
	}
	return out, mid, high
}

// theirMap is on somebody's card: they in the middle, and around them what there
// was with them of late. It leads to the whole map.
func (w *webbing) theirMap(got *ui.Signal[dealings], id string, name func() string) {
	t := w.T.Memory
	drawn := func() bool { return len(got.Get().Map.Near) > 0 }
	none := func() bool { x := got.Get(); return x.Read && x.Total == 0 }
	ui.Show(func() bool { return drawn() || none() }, func() {
		open := func() { w.mapOf(id, ui.Untrack(name)) }
		ui.Row().Style(s.Align(s.Center), s.Margin(16, 0, 6, 0)).Children(func() {
			ui.Text(func() string { return t.With(name()) }).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.Grow(1), s.MinWidth(0), oneLine)
			ui.Show(drawn, func() { button(t.OpenMap, nil, bare, open) })
		})
		ui.Show(none, func() { ui.Text(t.NoMap).Style(small) })
		ui.DynamicOn(func() string { return fmt.Sprintf("%+v", got.Get().Map) }, func(string) {
			if x := ui.Untrack(got.Get); len(x.Map.Near) > 0 {
				w.smallMap(x.Map, open)
			}
		})
	})
}

func (w *webbing) smallMap(a desk.Around, open func()) {
	all, mid, high := smallSpots(a)
	b := ui.ButtonBase().Label(w.T.Memory.OpenMap+" "+a.Centre.Name).OnClick(open).Style(card, s.NoShrink(true), s.Width(s.Fill), s.Height(high), s.Justify(s.Center), s.Overflow(s.Clip), s.Hover(s.BorderColor(accent)))
	b.Children(func() {
		ui.Box().Style(s.Position(s.Relative), s.Width(smallWide), s.Height(high), s.NoShrink(true)).Children(func() {
			ground := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(smallWide), s.Height(high))
			ground.Draw(func(p *ui.Painter, r ui.Rect) {
				p.FillRadialGradient(r, ui.RadialGradient{Stops: []ui.GradientStop{{Color: circleGround[desk.Work], At: 0}, {Color: paper, At: 1}}}, 0)
				for _, x := range all {
					p.StrokePath((&ui.Path{}).MoveTo(r.X+smallWide/2, r.Y+mid).LineTo(r.X+x.x, r.Y+x.y), 1+x.Close, s.Color(webInk))
				}
			})
			for _, x := range all {
				w.smallSpot(x)
			}
			ui.Box().Style(s.Position(s.Absolute), s.Left(smallWide/2-27), s.Top(mid-27), s.Radius(27), s.Padding(3), s.Background(paper)).Children(func() {
				w.portrait(a.Centre.ID, a.Centre.Name, false, 48)
			})
		})
	})
}

func (w *webbing) smallSpot(x smallSpot) {
	if x.Kind == "person" {
		ui.Column().Style(s.Position(s.Absolute), s.Left(x.x-30), s.Top(x.y-24), s.Width(60), s.Align(s.Center), s.Gap(2)).Children(func() {
			ui.Box().Style(s.Radius(17), s.Padding(2), s.Background(paper)).Children(func() { w.portrait(x.ID, x.Name, false, 30) })
			ui.Text(x.Name).Style(s.FontSize(11), s.MaxWidth(60), oneLine)
		})
		return
	}
	icon, look := markOf(x.Mote)
	e := ui.Row().Style(s.Position(s.Absolute), s.Left(x.x-68), s.Top(x.y-15), s.Width(136), s.Height(30), s.Padding(0, 8, 0, 4), s.Gap(5), s.Align(s.Center), s.Radius(15), s.Background(look.tint))
	if x.Kind == "matter" {
		e.Style(s.Radius(9), s.Background(paper), s.BorderWidth(1), s.BorderColor(hairline))
		if running(x.Mote) {
			e.Style(s.BorderWidth(1.5), s.BorderColor(look.ink))
		}
		if running(x.Mote) && x.Waits != "" {
			e.Style(s.Height(40), s.Top(x.y-20))
		}
	}
	e.Children(func() {
		if x.Kind == "matter" {
			glyph(icon, look, 20)
		} else {
			ui.Icon(icon).Style(s.Width(13), s.Height(13), s.Margin(0, 0, 0, 5), s.TextColor(look.ink), s.NoShrink(true))
		}
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			title := ui.Text(x.Name).Style(s.FontSize(11.5), s.MinWidth(0), oneLine)
			switch {
			case running(x.Mote):
				title.Style(s.FontWeight(s.Semibold))
			case over(x.Mote):
				title.Style(s.TextColor(softInk))
			case x.Kind != "matter":
				title.Style(s.TextColor(look.ink))
			}
			if running(x.Mote) && x.Waits != "" {
				ui.Text(w.waitsFor(x.Waits)).Style(s.FontSize(10.5), s.TextColor(look.ink), oneLine)
			}
		})
	})
}
