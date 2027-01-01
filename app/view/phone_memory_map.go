package view

import (
	"cmp"
	"math"
	"slices"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// Of indexes the original Near slice. Discarding a private node must never
// attach its children to a different parent, even for malformed older pages.
func (p *phoneShelf) phoneAround(a desk.Around) desk.Around {
	out := desk.Around{}
	if a.Centre == nil {
		return out
	}
	c := *a.Centre
	if c.Ref == "" {
		c = desk.Mote{Kind: "matter", N: c.N, Name: p.T.Memory.Recent}
		if c.N == 0 {
			c.Name = p.T.Memory.Yours
		}
	} else if !p.allowedNode(c.Kind) {
		return out
	}
	c.Origins = phoneOrigins(c.Origins)
	out.Centre = &c
	valid := func(x desk.Mote) bool { return x.Ref != "" && p.allowedNode(x.Kind) }
	indices := map[int]int{}
	for i, x := range a.Near {
		if valid(x) {
			indices[i] = len(out.Near)
			x.Origins = phoneOrigins(x.Origins)
			out.Near = append(out.Near, x)
		}
	}
	for _, x := range a.Far {
		if !valid(x) {
			continue
		}
		var ties []desk.Bond
		for _, b := range x.Of {
			if i, ok := indices[b.I]; ok {
				b.I = i
				ties = append(ties, b)
			}
		}
		x.Of, x.Origins = ties, phoneOrigins(x.Origins)
		if len(ties) > 0 {
			out.Far = append(out.Far, x)
		} else {
			out.Rest = append(out.Rest, x)
		}
	}
	for _, x := range a.Rest {
		if valid(x) {
			x.Origins = phoneOrigins(x.Origins)
			out.Rest = append(out.Rest, x)
		}
	}
	out.More = len(out.Rest)
	return out
}

func (p *phoneShelf) memoryMap(raw desk.Around) {
	t := p.T.Memory
	a := p.phoneAround(raw)
	if a.Centre == nil {
		ui.Text(t.Empty).Style(memorySmall)
		return
	}
	only := ui.NewSignal("0")
	choices := []string{"0"}
	if all := spread(a); len(all) >= 5 {
		for i, match := range sieves[1:] {
			if slices.ContainsFunc(all, match) && slices.ContainsFunc(all, func(x desk.Mote) bool { return !match(x) }) {
				choices = append(choices, strconv.Itoa(i+1))
			}
		}
	}
	ui.DynamicOn(only.Get, func(value string) {
		i, _ := strconv.Atoi(value)
		shown := sifted(a, i)
		more := ui.NewSignal(false)
		ui.Column().Style(s.Position(s.Relative), s.NoShrink(true), s.Margin(0, -16)).Children(func() {
			p.diagram(shown, more)
			if len(choices) > 1 {
				ui.Box().Style(s.Position(s.Absolute), s.Right(12), s.Top(8)).Children(func() {
					ui.SelectNamed(only, choices, func(value string) string { index, _ := strconv.Atoi(value); return t.Sieves[index] }).Label(t.Sieve).Style(s.Width(140))
				})
			}
		})
		ui.Show(more.Get, func() { p.mapRows(t.Rest, shown.Rest) })
		c := *shown.Centre
		if c.Ref == "" {
			return
		}
		ui.Column().Style(s.Gap(10)).Children(func() {
			ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
				pill(t.Kind[c.Kind], toneAccent)
				switch {
				case over(c):
					pill(t.Done, toneGood)
				case c.Waits != "":
					pill(p.waitsFor(c.Waits), toneWait)
				case running(c):
					pill(t.Going, toneQuiet)
				}
			})
			if c.Line != "" {
				ui.Text(c.Line).Style(normal).Selectable()
			}
			if c.Kind == "word" || c.Kind == "project" {
				ui.Text(func() string {
					text := t.In(c.N, p.ago(c.At.Time)())
					if len(c.With) > 0 {
						text += p.T.Space + t.Often(c.With)
					}
					return text
				}).Style(normal)
			}
			switch c.Kind {
			case "matter":
				button(t.Story, nil, plain, func() { p.detail(cmp.Or(c.ID, c.Ref)) }).Style(s.AlignSelf(s.Start))
			case "person":
				ui.Show(func() bool { return p.snap.Get().Folks }, func() {
					button(p.T.Recall.About, nil, plain, func() { p.follow(c.Kind, cmp.Or(c.ID, c.Ref)) }).Style(s.AlignSelf(s.Start))
				})
			}
		})
		p.reportSources(t.Whence.From, c.Origins)
		p.mapRows(t.Linked, runningFirst(shown.Near))
	})
}

func (p *phoneShelf) mapRows(title string, rows []desk.Mote) {
	if len(rows) == 0 {
		return
	}
	section(title, func() {
		for i, x := range rows {
			if i > 0 {
				line()
			}
			pressable(x.Name, func() { p.follow(x.Kind, phoneNodeKey(x)) }, func() {
				if x.Kind == "person" {
					p.contactPortrait(phoneNodeKey(x), x.Name, 24)
				} else {
					icon, look := markOf(x)
					glyph(icon, look, 24)
				}
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(x.Name).Style(memoryStrong, oneLine, s.When(over(x), s.FontWeight(400), s.TextColor(softInk)))
					ui.Text(func() string { return dotted(p.T.Memory.Kind[x.Kind], p.because(x.Tie)) }).Style(s.FontSize(labelPt), s.LineHeight(1.4), s.TextColor(s.Palette.TextMuted), oneLine)
					p.originLine(x.Origins)
				})
			})
		}
	})
}

func phoneNodeKey(x desk.Mote) string {
	if x.Kind == "person" || x.Kind == "matter" {
		return cmp.Or(x.ID, x.Ref)
	}
	return x.Ref
}

// Unlike fitting, never prune a ring. If the desktop solver runs out of
// space, keep its horizontal positions and open vertical gaps in the scrollable canvas.
func phoneBerths(a desk.Around, w float32) ([]berth, float32) {
	h := float32(460)
	if len(a.Near) == 0 {
		h = 260
	}
	all := berths(a, w, h)
	if !tight(all, w) {
		return all, h
	}
	order := make([]int, len(all))
	for i := range all {
		order[i] = i
	}
	slices.SortStableFunc(order, func(i, j int) int { return cmp.Compare(all[i].y, all[j].y) })
	for k, i := range order {
		b := &all[i]
		for _, j := range order[:k] {
			prev := all[j]
			if absX := float32(math.Abs(float64(b.x - prev.x))); absX < (b.w+prev.w)/2+12 {
				gap := float32(16)
				if i == 0 || j == 0 {
					_, gap = clearOf(w)
				}
				b.y = max(b.y, prev.y+(b.h+prev.h)/2+gap)
			}
		}
		b.y = float32(math.Ceil(float64(b.y)))
		h = max(h, b.y+b.h/2+50)
	}
	return all, h
}

func (p *phoneShelf) diagram(a desk.Around, more *ui.Signal[bool]) {
	t := p.T.Memory
	frame := ui.Column().Style(s.Width(s.Fill), s.NoShrink(true), s.Background(paper))
	size := frame.Size()
	frame.Children(func() {
		ui.DynamicOn(func() float32 { return size.Get().Width }, func(w float32) {
			if w <= 0 {
				return
			}
			all, h := phoneBerths(a, w)
			lines := phoneStrands(a, all, w, h)
			nodes := slices.Concat([]desk.Mote{*a.Centre}, a.Near, a.Far)
			selected := ui.NewSignal(0)
			ui.Box().Style(s.Position(s.Relative), s.Height(h), s.Width(s.Fill), s.NoShrink(true), s.Overflow(s.Clip)).Children(func() {
				ground := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill))
				ground.Draw(func(paint *ui.Painter, r ui.Rect) {
					id := selected.Peek()
					drawStrands(paint, r, lines, func(i int) berth { b := all[i]; b.x += r.X; b.y += r.Y; return b }, func(l strand) bool { return l.to == id })
				})
				ui.Effect(func() { selected.Get(); ground.Repaint() })
				for i, x := range nodes {
					b := all[i]
					ring := 1
					if i == 0 {
						ring = 0
					} else if i > len(a.Near) {
						ring = 2
					}
					node := ui.ButtonBase().Label(x.Name).Style(s.Position(s.Absolute), s.Left(b.x-b.w/2), s.Top(b.y-b.h/2), s.Width(b.w), s.Height(b.h), s.Align(s.Center), s.Justify(s.Center))
					node.OnClick(func() {
						if i == 0 {
							selected.Set(0)
							return
						}
						if selected.Peek() == i {
							p.focus(x.Kind, x.Ref)
							return
						}
						selected.Set(i)
					})
					p.spotBody(node, x, ring, b.w, b.h, func(d float32) { p.contactPortrait(phoneNodeKey(x), x.Name, d) })
				}
				ui.DynamicOn(selected.Get, func(i int) {
					if i == 0 {
						return
					}
					for _, l := range lines {
						if l.to != i || l.tie.Why == "recent" {
							continue
						}
						text := ui.Untrack(func() string { return p.because(l.tie) })
						if text == "" {
							continue
						}
						at := berth{w: min(wideAt(text, labelPt)+22, 280, w-16), h: 24}
						at.x, at.y = reasonAt(l, all, at.w, at.h, w, h)
						if !slices.ContainsFunc(all, func(b berth) bool { return at.box(2).hits(b.box(0), 0) }) {
							reasonLabel(text, at)
						}
						break
					}
				})
				if a.More > 0 {
					ui.Row().Style(s.Position(s.Absolute), s.Left(0), s.Width(s.Fill), s.Bottom(12), s.Justify(s.Center)).Children(func() {
						button(t.More(a.More), nil, plain, func() { more.Set(!more.Peek()) }).Style(s.Height(30), s.Radius(15), s.Background(quiet))
					})
				} else if len(a.Near) == 0 {
					text := t.Empty
					if a.Centre.Ref != "" {
						text = cmp.Or(t.Alone[a.Centre.Kind], text)
					}
					ui.Text(text).Style(s.Position(s.Absolute), s.Left(12), s.Right(12), s.Top(h/2+56), small, s.TextAlign(s.Center))
				}
			})
			// A second tap centres the node. The callout also exposes all parents
			// and direct navigation, including on dense maps with no free label space.
			ui.DynamicOn(selected.Get, func(i int) {
				if i == 0 {
					return
				}
				x := nodes[i]
				ui.Column().Style(card, s.Padding(12, 16), s.Gap(6)).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
						ui.Text(x.Name).Style(memoryStrong, s.Grow(1), s.MinWidth(0))
						iconButton(icons.X, p.T.Notes.Close, func() { selected.Set(0) })
					})
					for _, l := range lines {
						if l.to == i {
							ui.Text(func() string {
								parent := ""
								if l.from != 0 {
									parent = nodes[l.from].Name
								}
								return dotted(parent, p.because(l.tie))
							}).Style(memorySmall)
						}
					}
					if x.Line != "" {
						ui.Text(x.Line).Style(normal)
					}
					p.originLine(x.Origins)
					ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
						button(t.OpenMap, icons.Brain, plain, func() { p.focus(x.Kind, x.Ref) })
						if x.Kind == "matter" {
							button(t.Story, nil, bare, func() { p.detail(phoneNodeKey(x)) })
						}
						if x.Kind == "person" && p.snap.Peek().Folks {
							button(p.T.Recall.About, nil, bare, func() { p.follow(x.Kind, phoneNodeKey(x)) })
						}
					})
				})
			})
		})
	})
}

// Keep the desktop curves. When a control point falls outside a narrow
// viewport, reduce just that bend until the whole curve fits inside.
func phoneStrands(a desk.Around, all []berth, width, height float32) []strand {
	lines := strands(a, all)
	for i := range lines {
		l := &lines[i]
		left, right := all[l.from], all[l.to]
		for abs := float32(math.Abs(float64(l.bend))); abs > 0.001; abs /= 2 {
			x := (left.x+right.x)/2 - (right.y-left.y)*l.bend
			y := (left.y+right.y)/2 + (right.x-left.x)*l.bend
			if x >= 2 && x <= width-2 && y >= 2 && y <= height-2 {
				break
			}
			l.bend /= 2
		}
	}
	return lines
}
