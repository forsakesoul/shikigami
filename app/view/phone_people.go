package view

import (
	"fmt"
	"slices"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// -1 removes the filter. Zero is a separate group, never "never talked".
func phonePeople(list []desk.Known, ring int) []desk.Known {
	if ring < 0 {
		return list
	}
	return slices.DeleteFunc(slices.Clone(list), func(k desk.Known) bool { return ringOf(k) != ring })
}

func (m *Model) phoneRingFilter(ring, page *ui.Signal[int]) {
	t := m.T
	ui.DynamicOn(ring.Get, func(selected int) {
		ui.Row().Style(s.Wrap(true), s.Gap(6)).Children(func() {
			for _, n := range []int{-1, 1, 2, 3, 0} {
				label := t.Net.Rings[n]
				if n < 0 {
					label = t.Folks.AnyFrequency
				} else if n == 0 {
					label = t.Net.NotCounted
				}
				kind := plain
				if selected == n {
					kind = primary
				}
				button(label, nil, kind, func() { page.Set(0); ring.Set(n) }).Style(s.Padding(0, 10), s.Height(38))
			}
		})
	})
}

func phoneMapPeople(list []desk.Known, c desk.Circle) []desk.Known {
	active := slices.DeleteFunc(staying(list), func(k desk.Known) bool { return !k.In(c) })
	return closestFirst(without(active, c))
}

// Keep one desktop frequency ring per frame. The phone has no room membership
// or reporting lines, so the only spokes connect the user to each contact.
func phoneFrames(list []desk.Known) (frames [][]desk.Known) {
	for len(list) > 0 {
		n := 1
		for n < len(list) && n < 6 && ringOf(list[n]) == ringOf(list[0]) {
			n++
		}
		frames = append(frames, list[:n])
		list = list[n:]
	}
	return
}

func (m *Model) phonePeopleMap(list []desk.Known, c desk.Circle, page *ui.Signal[int], show func(desk.Known)) {
	frames := phoneFrames(list)
	t := m.T
	ui.DynamicOn(func() int { return min(page.Get(), len(frames)-1) }, func(i int) {
		group := frames[i]
		label := t.Net.Rings[ringOf(group[0])]
		if label == "" {
			label = t.Net.NotCounted
		}
		ui.Column().Style(card, s.NoShrink(true)).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Justify(s.Center), s.Padding(4), s.Gap(6)).Children(func() {
				if len(frames) > 1 {
					iconButton(icons.ChevronLeft, t.Folks.Previous, func() { page.Set(max(0, i-1)) }).Style(s.Width(44), s.Height(44)).Disabled(func() bool { return i == 0 })
					label = fmt.Sprintf("%s  %d/%d", label, i+1, len(frames))
				}
				ui.Text(label).Style(strong, s.Grow(1), s.MinWidth(0), s.TextAlign(s.Center))
				if len(frames) > 1 {
					iconButton(icons.ChevronRight, t.Folks.Next, func() { page.Set(min(len(frames)-1, i+1)) }).Style(s.Width(44), s.Height(44)).Disabled(func() bool { return i == len(frames)-1 })
				}
			})
			m.phoneOrbit(group, c, show)
		})
	})
}

func (m *Model) phoneOrbit(group []desk.Known, c desk.Circle, show func(desk.Known)) {
	w := &webbing{Model: m}
	area := ui.Box().Style(s.Position(s.Relative), s.Width(s.Fill), s.Height(286), s.NoShrink(true))
	size := area.Size()
	// Opposite pairs first. Each row reserves space for a portrait and two lines.
	places := []pt{{.25, 45}, {.75, 241}, {.75, 45}, {.25, 241}, {.17, 143}, {.83, 143}}
	area.Children(func() {
		ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill)).Draw(func(p *ui.Painter, r ui.Rect) {
			for _, at := range places[:len(group)] {
				path := (&ui.Path{}).MoveTo(r.X+r.W/2, r.Y+143).LineTo(r.X+r.W*at.x, r.Y+at.y)
				p.StrokePath(path, 2, orbitInk)
			}
		})
		ui.Box().Style(s.Position(s.Absolute), s.Left(func() float32 { return size.Get().Width/2 - 26 }), s.Top(117), s.Width(52), s.Height(52), s.Radius(26), s.Background(quiet), s.Align(s.Center), s.Justify(s.Center)).Children(func() { ui.Text(m.T.Net.Me).Style(strong) })
		for j, k := range group {
			at := places[j]
			circle := inside(k, c)

			ui.ButtonBase().Label(k.Name).OnClick(func() { show(k) }).Style(s.Position(s.Absolute), s.Top(at.y-42), s.Left(s.Percent(at.x*100-16)), s.Width(s.Percent(32)), s.Height(84), s.Direction(s.Vertical), s.Align(s.Center), s.Justify(s.Center), s.Background(paper), s.Radius(12)).Children(func() {
				m.portrait(k.ID, k.Name, false, 38)
				ui.Text(k.Name).Style(strong, oneLine, s.Width(s.Fill), s.TextAlign(s.Center))
				label := w.circleName(circle)
				if c == "" && both(k) {
					label = dotted(m.T.Net.Work, m.T.Net.Life)
				}
				ui.Text(label).Style(small, oneLine, s.Width(s.Fill), s.TextAlign(s.Center), s.TextColor(circleInk[circle].ink))
			})
		}
	})
}
