package view

import (
	"cmp"
	"fmt"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// tier is a group of the list: a circle, and how the user knows them.
type tier struct {
	circle desk.Circle
	degree int
}

func (w *webbing) ranks() (out []tier) {
	list := circles[1:]
	if c := w.in(); c != "" {
		list = []desk.Circle{c}
	}
	for _, c := range list {
		for _, d := range []int{1, 2} {
			if len(w.within(tier{c, d})) > 0 {
				out = append(out, tier{c, d})
			}
		}
	}
	return out
}

func (w *webbing) within(r tier) (ids []string) {
	for _, k := range w.shown() {
		if k.In(r.circle) && (k.Degree == 1) == (r.degree == 1) {
			ids = append(ids, k.ID)
		}
	}
	return ids
}

func scroll(fn func()) {
	ui.ScrollView().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.Padding(4, 20, 20, 20), s.Gap(14)).Children(fn)
	})
}

func (w *webbing) list() {
	t := w.T.Net
	ui.Column().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		scroll(func() {
			ui.For(w.ranks, func(r tier) tier { return r }, func(r tier) {
				ui.Column().Style(s.NoShrink(true)).Children(func() {
					ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Padding(6, 10, 4, 10)).Children(func() {
						pill(w.circleName(r.circle), circleInk[r.circle])
						text := t.FirstHand
						if r.degree != 1 {
							text = t.SecondHand
						}
						ui.Text(text).Style(s.FontSize(13), s.FontWeight(s.Semibold))
					})
					ui.For(func() []string { return w.within(r) }, func(id string) string { return id }, func(id string) { w.entry(id, r) })
				})
			})
		})
		ui.Show(func() bool { return len(w.picked.Get()) > 0 }, w.together)
	})
}

func (w *webbing) chosenGround(id string) s.Attr {
	return s.Background(func() s.Color {
		if w.chosen.Get() == id {
			return chosenRow
		}
		return s.Transparent
	})
}

// entry is somebody in the list: who they are, and where or through whom.
func (w *webbing) entry(id string, r tier) {
	now := func() desk.Known { return w.person(id) }
	name := ui.Untrack(now).Name
	text := func(whats ...string) func() string {
		return func() string {
			var out []string
			for _, x := range now().Sides {
				if x.Circle != r.circle {
					continue
				}
				for _, what := range whats {
					if p := x.Of(what); p.Text != "" && !slices.Contains(out, p.Text) {
						if !p.Sure {
							p.Text = w.T.Guessed(p.Text)
						}
						out = append(out, p.Text)
					}
				}
			}
			return dotted(out...)
		}
	}
	ui.Row().Style(s.Gap(2), s.Padding(0, 0, 0, 10), s.Radius(9), s.Align(s.Center), s.Hover(s.Background(quiet)), w.chosenGround(id)).Children(func() {
		on := ui.NewSignal(ui.Untrack(func() bool { return w.picked.Get()[id] }))
		ui.Watch(func() bool { return w.picked.Get()[id] }, func(v, _ bool) { on.Set(v) })
		ui.Checkbox(on, "").Label(w.T.Net.SetFor + " " + name).OnChange(func() {
			next := map[string]bool{}
			for k := range w.picked.Peek() {
				next[k] = true
			}
			if delete(next, id); on.Peek() {
				next[id] = true
			}
			w.picked.Set(next)
		})
		ui.ButtonBase().Label(name).OnClick(func() { w.choose(id) }).Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Align(s.Center), s.Gap(10), s.Padding(7, 10, 7, 6), s.Radius(9)).Children(func() {
			w.portrait(id, name, false, 32)
			cell := func(grow float32, text func() string, more ...s.Attr) {
				ui.Text(text).Style(append([]s.Attr{s.FontSize(13), s.Grow(grow), s.Basis(0), s.MinWidth(0), oneLine}, more...)...)
			}
			cell(1, func() string { return now().Name }, s.FontWeight(s.Semibold))
			cell(1.2, text("relation", "title"))
			cell(1.2, func() string {
				if k := now(); k.Degree != 1 {
					if via := w.person(k.Via).Name; via != "" {
						return w.T.Net.Through(via)
					}
				}
				return text("team", "city", "about")()
			}, s.TextColor(s.Palette.TextMuted))
		})
	})
}

// together changes one thing for all that are picked.
func (w *webbing) together() {
	t := w.T.Net
	what, value := ui.NewSignal("team"), ui.NewSignal("")
	ui.Watch(what.Get, func(string, string) { value.Set("") })
	keys := func() []string {
		var out []string
		for _, k := range w.web().People {
			if !w.picked.Get()[k.ID] {
				continue
			}
			for _, x := range k.Sides {
				if x.Circle == desk.Work {
					out = append(out, x.Key)
					break
				}
			}
		}
		return out
	}
	ui.Row().Style(s.Padding(10, 20), s.Gap(8), s.Align(s.Center), s.NoShrink(true), s.Background(pane)).Children(func() {
		ui.Text(func() string { return t.Chosen(len(keys())) }).Style(strong, s.NoWrap(true), s.NoShrink(true))
		ui.SelectNamed(what, []string{"team", "city", "office", "near", "tone", "care"}, func(x string) string { return t.Parts[x] }).Label(t.SetFor).Style(s.Width(140))
		ui.Box().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.DynamicOn(what.Get, func(x string) {
				if names := w.names(x); names != nil {
					ui.SelectNamed(value, append([]string{""}, ordered(x)...), func(v string) string { return cmp.Or(names[v], t.NotSet) }).Label(t.Parts[x]).Style(s.Width(s.Fill))
				} else {
					ui.TextInput(value).Placeholder(t.Parts[x]).Label(t.Parts[x]).Style(s.Width(s.Fill), s.Height(30), s.FontSize(13))
				}
			})
		})
		button(t.Apply, nil, primary, func() {
			w.note(desk.Action{Do: desk.NoteSet, ID: strings.Join(ui.Untrack(keys), ","), Tag: what.Peek(), Text: strings.TrimSpace(value.Peek())})
			w.picked.Set(map[string]bool{})
		}).Disabled(func() bool { return w.locked.Get() || len(keys()) == 0 || strings.TrimSpace(value.Get()) == "" })
		iconButton(icons.X, w.T.Cancel, func() { w.picked.Set(map[string]bool{}) })
	})
}

// names are the choices of a part that is not written freely.
func (w *webbing) names(what string) map[string]string {
	t := w.T.Net
	return map[string]map[string]string{"tone": t.Tones, "care": t.Cares, "near": t.Near}[what]
}

func ordered(what string) []string {
	return map[string][]string{"tone": {"brief", "direct", "polite", "casual"}, "care": {"ask", "show"}, "near": {"yes", "no"}}[what]
}

// branch is a line of the organisation: a team, or somebody in it.
type branch struct {
	id, title string
	depth     int
	reports   int
	// last: nobody follows at this depth, so its line ends here. open are the
	// depths above whose lines go on.
	last bool
	open uint
}

// tree is who reports to whom, the user among them; those of whom only the
// team is known come under it, and the others last.
func tree(people []desk.Known, me []desk.Part, unsorted string) []branch {
	by, under := map[string]desk.Known{}, map[string][]desk.Known{}
	side := func(k desk.Known) desk.Side {
		if k.ID == "me" {
			return desk.Side{Key: "me", App: "lark", Parts: me}
		}
		return find(k.Sides, func(x desk.Side) bool { return x.App == "lark" })
	}
	led := slices.ContainsFunc(people, func(k desk.Known) bool { return side(k).Of("boss").To == "me" })
	if led || (desk.Side{Parts: me}).Of("boss").To != "" {
		people = append([]desk.Known{{ID: "me"}}, people...)
	}
	for _, k := range people {
		if key := side(k).Key; key != "" {
			by[key] = k
		}
	}
	var tops []desk.Known
	for _, k := range people {
		x := side(k)
		if x.Key == "" {
			continue
		}
		if up := x.Of("boss").To; up != "" && up != x.Key && by[up].ID != "" {
			under[up] = append(under[up], k)
		} else {
			tops = append(tops, k)
		}
	}
	var out []branch
	done := map[string]bool{}
	var walk func(k desk.Known, depth int, last bool, open uint)
	walk = func(k desk.Known, depth int, last bool, open uint) {
		if done[k.ID] {
			return
		}
		done[k.ID] = true
		list := under[side(k).Key]
		out = append(out, branch{id: k.ID, depth: depth, reports: len(list), last: last, open: open})
		if !last && depth > 0 {
			open |= 1 << depth
		}
		for i, x := range list {
			walk(x, depth+1, i == len(list)-1, open)
		}
	}
	teams, alone := []string{}, map[string][]desk.Known{}
	for _, k := range tops {
		if len(under[side(k).Key]) > 0 {
			walk(k, 0, true, 0)
			continue
		}
		team := side(k).Of("team").Text
		if alone[team] == nil && team != "" {
			teams = append(teams, team)
		}
		alone[team] = append(alone[team], k)
	}
	// Two who are said to report to each other have no top.
	for _, k := range people {
		if side(k).Key != "" && len(under[side(k).Key]) > 0 {
			walk(k, 0, true, 0)
		}
	}
	slices.Sort(teams)
	if len(alone[""]) > 0 {
		teams = append(teams, "")
	}
	for _, team := range teams {
		out = append(out, branch{title: cmp.Or(team, unsorted)})
		for i, k := range alone[team] {
			walk(k, 1, i == len(alone[team])-1, 0)
		}
	}
	return out
}

const (
	orgStep = 40
	orgRow  = 46
)

func (w *webbing) org() {
	t := w.T.Net
	of := func() []branch { return tree(w.shown(), w.web().Me, t.Unsorted) }
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		scroll(func() {
			ui.Column().Children(func() {
				ui.For(of, func(b branch) string { return fmt.Sprint(b) }, w.limb)
			})
		})
	}, func() { nothing(icons.Users, t.Unsorted, "", nil) })
}

// limb is a line of the organisation, tied to the one above it.
func (w *webbing) limb(b branch) {
	if b.id == "" {
		ui.Box().Style(s.Padding(16, 10, 6, 10), s.NoShrink(true)).Children(func() {
			ui.Text(b.title).Style(s.FontSize(13), s.FontWeight(s.Semibold))
		})
		return
	}
	depth := min(b.depth, 8)
	now := func() desk.Known {
		if b.id == "me" {
			return desk.Known{ID: "me", Name: w.T.Net.Me, Sides: []desk.Side{{Circle: desk.Work, App: "lark", Key: "me", Parts: w.web().Me}}}
		}
		return w.person(b.id)
	}
	name := ui.Untrack(now).Name
	ui.Row().Style(s.Height(orgRow), s.NoShrink(true), s.Align(s.Stretch)).Children(func() {
		if depth > 0 {
			ui.Box().Style(s.Width(float32(depth)*orgStep), s.NoShrink(true)).Draw(func(p *ui.Painter, r ui.Rect) {
				middle := func(d int) float32 { return r.X + float32(d-1)*orgStep + 26 }
				for d := 1; d < depth; d++ {
					if b.open&(1<<d) != 0 {
						p.Line(middle(d), r.Y, middle(d), r.Y+r.H, 1.5, orbitInk)
					}
				}
				end := r.Y + r.H
				if b.last {
					end = r.Y + r.H/2
				}
				p.Line(middle(depth), r.Y, middle(depth), end, 1.5, orbitInk)
				p.Line(middle(depth), r.Y+r.H/2, r.X+r.W+6, r.Y+r.H/2, 1.5, orbitInk)
			})
		}
		ui.ButtonBase().Label(name).OnClick(func() {
			if b.id == "me" {
				w.choose("")
			} else {
				w.choose(b.id)
			}
		}).Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Align(s.Center), s.Gap(10), s.Padding(0, 10), s.Radius(9), s.Hover(s.Background(quiet)), w.chosenGround(b.id)).Children(func() {
			w.portrait(b.id, name, false, 32)
			ui.Text(func() string { return now().Name }).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.NoWrap(true))
			ui.Text(func() string {
				x := find(now().Sides, func(x desk.Side) bool { return x.App == "lark" })
				out := []string{}
				for _, what := range []string{"title", "team"} {
					if p := x.Of(what); p.Text != "" {
						out = append(out, p.Text)
					}
				}
				line := dotted(out...)
				if p := x.Of("boss"); p.Text != "" && !p.Sure {
					line = w.T.Guessed(line)
				}
				return line
			}).Style(s.FontSize(13), s.TextColor(s.Palette.TextMuted), s.Grow(1), s.MinWidth(0), oneLine)
			if b.reports > 0 {
				ui.Text(itoa(b.reports)).Tooltip(w.T.Net.Reports(b.reports)).Style(small, digits)
			}
		})
	})
}
