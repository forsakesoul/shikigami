package view

import (
	"cmp"
	"slices"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
)

func (p *phoneShelf) memoryMap(a desk.Around) {
	t := p.T.Memory
	if a.Centre == nil {
		ui.Text(t.Empty).Style(small)
		return
	}
	c := *a.Centre
	if c.Ref == "" {
		c.Name = t.Recent
		if c.N == 0 {
			c.Name = t.Yours
		}
	} else if !p.allowedNode(c.Kind) {
		ui.Text(t.NotFound).Style(small)
		return
	}
	a.Centre = &c
	ui.Text(c.Name).Style(heading)
	if c.Line != "" {
		ui.Text(c.Line).Style(normal)
	}
	if len(c.With) > 0 {
		ui.Text(t.Often(c.With)).Style(small)
	}
	p.originLine(phoneOrigins(c.Origins))
	if c.Ref != "" {
		switch c.Kind {
		case "matter":
			button(t.Story, nil, plain, func() { p.detail(cmp.Or(c.ID, c.Ref)) })
		case "person":
			ui.Show(func() bool { return p.snap.Get().Folks }, func() {
				button(p.T.Recall.About, nil, plain, func() { p.follow(c.Kind, cmp.Or(c.ID, c.Ref)) })
			})
		}
	}
	if len(a.Near)+len(a.Rest)+len(a.Far) == 0 {
		ui.Text(cmp.Or(t.Alone[c.Kind], t.Empty)).Style(small)
		return
	}
	only := ui.NewSignal(0)
	if all := spread(a); len(all) >= 5 {
		ui.Row().Style(s.Wrap(true), s.Gap(6)).Children(func() {
			for i, match := range sieves {
				if i != 0 && !slices.ContainsFunc(all, match) {
					continue
				}
				button(t.Sieves[i], nil, plain, func() { only.Set(i) }).Disabled(func() bool { return only.Get() == i })
			}
		})
	}
	ui.DynamicOn(only.Get, func(i int) {
		a := sifted(a, i)
		p.diagram(a)
		for _, part := range []struct {
			title string
			nodes []desk.Mote
		}{{t.Linked, a.Near}, {t.FoundToo, a.Far}, {t.Rest, a.Rest}} {
			first := true
			for _, x := range part.nodes {
				if !p.allowedNode(x.Kind) {
					continue
				}
				if first {
					caption(part.title)
					first = false
				}
				why := ui.Untrack(func() string { return p.because(x.Tie) })
				for _, b := range x.Of {
					if b.I >= 0 && b.I < len(a.Near) && p.allowedNode(a.Near[b.I].Kind) {
						why = dotted(why, a.Near[b.I].Name, ui.Untrack(func() string { return p.because(b) }))
					}
				}
				key := x.Ref
				if x.Kind == "person" || x.Kind == "matter" {
					key = cmp.Or(x.ID, key)
				}
				p.link(x.Kind, key, x.Name, dotted(why, x.Line), x.At.Time, x.Origins)
			}
		}
	})
}

// Use the desktop layout for the first ring. Leave every node and the
// second ring in the list below, including those too wide to fit.
func (p *phoneShelf) diagram(a desk.Around) {
	a.Far = nil
	a.Near = slices.DeleteFunc(slices.Clone(a.Near), func(x desk.Mote) bool { return x.Ref == "" || !p.allowedNode(x.Kind) })
	if len(a.Near) == 0 {
		return
	}
	const height = 390
	box := ui.Box().Style(s.Width(s.Fill), s.Height(height), s.NoShrink(true), s.Background(quiet), s.Radius(16))
	size := box.Size()
	box.Children(func() {
		ui.DynamicOn(func() float32 { return size.Get().Width }, func(w float32) {
			if w <= 0 {
				return
			}
			ring, positions := fitting(a, w, height)
			for len(ring.Near) > 1 && tight(positions, w) {
				ring.Near = ring.Near[:len(ring.Near)-1]
				positions = berths(ring, w, height)
			}
			ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill)).Draw(func(p *ui.Painter, r ui.Rect) {
				c := positions[0]
				for _, b := range positions[1:] {
					p.StrokePath((&ui.Path{}).MoveTo(r.X+c.x, r.Y+c.y).LineTo(r.X+b.x, r.Y+b.y), 1.5, webInk)
				}
			})
			for i, x := range append([]desk.Mote{*ring.Centre}, ring.Near...) {
				b := positions[i]
				node := ui.ButtonBase().Label(x.Name).Style(s.Position(s.Absolute), s.Left(b.x-b.w/2), s.Top(b.y-b.h/2), s.Width(b.w), s.Height(b.h), s.Align(s.Center), s.Justify(s.Center))
				if i > 0 {
					node.OnClick(func() { p.focus(x.Kind, x.Ref) })
					if x.Kind != "person" {
						p.markedSpot(node, x, 1, b.h)
						continue
					}
				}
				node.Style(s.Background(paper), s.Radius(12), s.BorderWidth(1), s.BorderColor(accent), s.Padding(0, 4)).Children(func() {
					if x.Kind == "person" {
						face(x.Name, false, 32)
					}
					ui.Text(x.Name).Style(strong, oneLine, s.MaxWidth(s.Fill))
				})
			}
		})
	})
}
