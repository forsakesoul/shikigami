package view

import (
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
		ui.ButtonBase().Label(t.Folks.AnyFrequency).Style(s.Justify(s.Center), s.Align(s.Center), s.NoShrink(true)).Children(func() { ui.Icon(icons.SlidersHorizontal).Style(s.Width(16), s.Height(16)) }).Menu(func(menu *ui.Menu) {
			for _, r := range []int{-1, 1, 2, 3, 0} {
				name := t.Net.Rings[r]
				if r < 0 {
					name = t.Folks.AnyFrequency
				} else if r == 0 {
					name = t.Net.NotCounted
				}
				menu.Item(name).Checked(r == selected).OnClick(func() { page.Set(0); ring.Set(r) })
			}
		}).Style(s.Width(38), s.Height(38), s.TextColor(func() s.Color {
			if ring.Get() >= 0 {
				return accent
			}
			return s.Palette.TextMuted
		}))
	})
}

func phoneMapPeople(list []desk.Known, c desk.Circle) []desk.Known {
	active := slices.DeleteFunc(staying(list), func(k desk.Known) bool { return !k.In(c) || k.Seldom })
	return closestFirst(without(active, c))
}

// Give the desktop graph its own view of the current phone page. The
// snapshot, lookup and images are local to the graph and never cached on disk.
func (m *Model) phonePeopleMap(list []desk.Known, often, c int, graphCircle, mode *ui.Signal[int], who *ui.Signal[string], open *ui.Signal[bool]) {
	if len(phoneMapPeople(list, folkCircles[c])) == 0 {
		ui.Column().Style(s.Grow(1), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
			button(m.T.Net.List, icons.Users, plain, func() { mode.Set(1) })
		})
		return
	}
	data := desk.Net{People: list}
	data.Counted.State, data.Counted.Often = "done", often
	model := &Model{svc: m.svc, T: m.T, post: m.post, now: m.now, peopleTab: mode, snap: ui.NewSignalFunc(desk.Snapshot{Net: &data}, nil)}
	selected := ui.NewSignal(who.Peek())
	w := &webbing{Model: model, circle: graphCircle, query: ui.NewSignal(""), chosen: selected, edit: ui.NewSignal(""), room: ui.NewSignal(""), sought: ui.NewSignalFunc(sought{}, nil)}
	ui.Watch(selected.Get, func(id, _ string) {
		if id != "" {
			who.Set(id)
			open.Set(true)
		}
	})
	ui.Watch(open.Get, func(on, _ bool) {
		if !on {
			selected.Set("")
		}
	})
	// A tap on Fans should open the corresponding contacts, with a way
	// back to all circles even when the page has no other contacts.
	ui.DynamicOn(w.circle.Get, func(index int) {
		if index != c {
			ui.Row().Style(s.Padding(6, 16), s.Background(paper), s.Align(s.Center)).Children(func() {
				button(w.T.Net.All, icons.ChevronLeft, bare, func() { w.circle.Set(c) })
				ui.Text(w.circleName(circles[index])).Style(strong)
			})
		}
		w.graph()
	})
}
