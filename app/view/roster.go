package view

import (
	"cmp"
	"fmt"
	"maps"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// ringLeft is the last group of the list: who left the company.
const ringLeft = 4

// ringKind groups private life by what people are to the user, once that is
// known of anybody. Whoever is talked to more still comes first.
const ringKind = 5

// ringSeldom is for those who are not in the graph.
const ringSeldom = 6

// kinds are those relations in the order of the list; the last has none.
var kinds = []string{"family", "friend", "classmate", "colleague", "former", "client", "service", "online", ""}

// tier is a group of the list: a circle, and how the user knows them.
type tier struct {
	circle desk.Circle
	ring   int
	kind   string
}

func (w *webbing) ranks() (out []tier) {
	list := sorts
	if c := w.in(); c != "" {
		list = []desk.Circle{c}
	}
	for _, c := range list {
		var tiers []tier
		if c == desk.Life && slices.ContainsFunc(w.web().People, func(k desk.Known) bool { return kindOf(k) != "" }) {
			for _, k := range kinds {
				tiers = append(tiers, tier{c, ringKind, k})
			}
		} else {
			for _, d := range []int{1, 2, 3, 0} {
				tiers = append(tiers, tier{circle: c, ring: d})
			}
		}
		for _, r := range append(tiers, tier{circle: c, ring: ringSeldom}) {
			if len(w.within(r)) > 0 {
				out = append(out, r)
			}
		}
	}
	if last := (tier{circle: desk.Work, ring: ringLeft}); slices.Contains(list, desk.Work) && len(w.within(last)) > 0 {
		out = append(out, last)
	}
	return out
}

// leadersFirst puts who leads more before the others, who keep their order.
func leadersFirst(people []desk.Known) []desk.Known {
	out := slices.Clone(people)
	slices.SortStableFunc(out, func(a, b desk.Known) int { return b.Lead - a.Lead })
	return out
}

func (w *webbing) within(r tier) (ids []string) {
	people := w.shown()
	if r.circle == desk.Work {
		people = leadersFirst(people)
	}
	for _, k := range people {
		ring := ringOf(k)
		if k.Left != "" && r.circle == desk.Work {
			ring = ringLeft
		} else if k.Seldom {
			ring = ringSeldom
		}
		if k.In(r.circle) && (ring == r.ring || r.ring == ringKind && !k.Seldom && kindOf(k) == r.kind) {
			ids = append(ids, k.ID)
		}
	}
	return ids
}

func (w *webbing) scroll(fn func()) {
	ui.ScrollView().TrackScroll(w.scrolled("list")).Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.Padding(4, 20, 20, 20), s.Gap(14)).Children(fn)
	})
}

func (w *webbing) list() {
	ui.Column().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		w.scroll(func() {
			ui.Show(func() bool { return w.unsure() && w.guessedMine() > 0 }, func() {
				ui.ButtonBase().Label(w.T.Net.Me).OnClick(func() { w.choose("me") }).Style(s.Width(s.Fill), s.NoShrink(true), s.Justify(s.Start), s.Align(s.Center), s.Gap(10), s.Padding(7, 10), s.Radius(9), tintChange, s.Hover(s.Background(quiet)), w.chosenGround("me")).Children(func() {
					w.portrait("me", w.T.Net.Me, false, 32)
					ui.Text(w.T.Net.Me).Style(s.FontSize(13), s.FontWeight(s.Semibold), oneLine)
				})
			})
			ui.For(w.ranks, func(r tier) tier { return r }, func(r tier) {
				group := ui.Column().Style(s.NoShrink(true))
				if r.ring == ringLeft && w.toLeft {
					w.toLeft = false
					w.post(func() { group.ScrollIntoView(ui.ScrollIntoViewOptions{Align: s.Start}) })
				}
				group.Children(func() {
					ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Padding(6, 10, 4, 10)).Children(func() {
						pill(w.circleName(r.circle), circleInk[r.circle])
						ui.Text(func() string { return w.tierName(r) }).Style(s.FontSize(13), s.FontWeight(s.Semibold))
						if r.circle == desk.Unsorted {
							button(w.T.Hide.PickAll, nil, bare, func() {
								next := maps.Clone(w.picked.Peek())
								for _, id := range ui.Untrack(func() []string { return w.within(r) }) {
									next[id] = true
								}
								w.picked.Set(next)
							}).Label(w.T.Hide.PickAll + " " + ui.Untrack(func() string { return w.tierName(r) }))
						}
					})
					ui.For(func() []string { return w.within(r) }, func(id string) string { return id }, func(id string) { w.entry(id, r) })
				})
			})
			w.heardList()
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
	ui.Row().Style(s.Gap(2), s.Padding(0, 0, 0, 10), s.Radius(9), s.Align(s.Center), tintChange, s.Hover(s.Background(quiet)), w.chosenGround(id)).Children(func() {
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
			if r.ring == ringLeft {
				ui.Row().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(6), s.Align(s.Center)).Children(func() {
					ui.Text(func() string { return now().Name }).Style(s.FontSize(13), s.FontWeight(s.Semibold), oneLine)
					pill(w.T.Net.Left, goneTone)
				})
			} else {
				cell(1, func() string { return now().Name }, s.FontWeight(s.Semibold))
			}
			cell(1.2, text("relation", "title"))
			cell(1.2, func() string {
				return cmp.Or(brought(now(), w.query.Get()), text("team", "city")())
			}, s.TextColor(s.Palette.TextMuted))
		})
	})
}

// tierName is what stands over a group of the list.
func (w *webbing) tierName(r tier) string {
	switch r.ring {
	case ringKind:
		return cmp.Or(w.T.Net.Relates[r.kind], w.T.Net.NoKind)
	case ringSeldom:
		return w.T.Hide.Seldom
	}
	return w.ringName(r.ring, w.web())
}

// together changes one thing for all that are picked.
func (w *webbing) together() {
	t := w.T.Net
	first := "team"
	if !ui.Untrack(func() bool {
		return slices.ContainsFunc(w.web().People, func(k desk.Known) bool {
			return w.picked.Get()[k.ID] && slices.ContainsFunc(k.Sides, func(x desk.Side) bool { return x.Circle == desk.Work && !x.Placed })
		})
	}) {
		first = "circle"
	}
	what, value := ui.NewSignal(first), ui.NewSignal("")
	ui.Watch(what.Get, func(string, string) { value.Set("") })
	keys := func() []string {
		var out []string
		for _, k := range w.web().People {
			if !w.picked.Get()[k.ID] {
				continue
			}
			for _, x := range k.Sides {
				if what.Get() == "circle" {
					if x.App != "lark" && (x.Circle != desk.Work || x.Placed) {
						out = append(out, x.Key)
					}
					continue
				}
				// How somebody is mentioned is the same for work and private life.
				if x.Circle == desk.Work && !x.Placed || what.Get() == "pron" {
					out = append(out, x.Key)
					break
				}
			}
		}
		return out
	}
	ui.Row().Style(s.Padding(10, 20), s.Gap(8), s.Align(s.Center), s.NoShrink(true), s.Background(pane)).Children(func() {
		ui.Text(func() string { return t.Chosen(len(keys())) }).Style(strong, s.NoWrap(true), s.NoShrink(true))
		ui.SelectNamed(what, []string{"team", "city", "office", "near", "tone", "pron", "care", "circle"}, w.partName).Label(t.SetFor).Style(s.Width(140))
		ui.Box().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.DynamicOn(what.Get, func(x string) {
				if names := w.names(x); names != nil {
					ui.SelectNamed(value, append([]string{""}, w.orders(x)...), func(v string) string { return cmp.Or(names[v], t.NotSet) }).Label(w.partName(x)).Style(s.Width(s.Fill))
				} else {
					ui.TextInput(value).Placeholder(t.Parts[x]).Label(t.Parts[x]).Style(s.Width(s.Fill), s.Height(30), s.FontSize(13))
				}
			})
		})
		button(t.Apply, nil, primary, func() {
			a := desk.Action{Do: desk.NoteSet, ID: strings.Join(ui.Untrack(keys), ","), Tag: what.Peek(), Text: strings.TrimSpace(value.Peek())}
			if a.Tag == "circle" {
				a = desk.Action{Do: desk.NoteMove, ID: a.ID, Tag: a.Text}
			}
			w.note(a)
			w.picked.Set(map[string]bool{})
		}).Disabled(func() bool { return w.locked.Get() || len(keys()) == 0 || strings.TrimSpace(value.Get()) == "" })
		iconButton(icons.X, w.T.Cancel, func() { w.picked.Set(map[string]bool{}) })
	})
}

// partName is what a part is called on the card.
func (w *webbing) partName(what string) string {
	if what == "pron" {
		return w.T.Prons.Label
	}
	if what == "circle" {
		return w.T.Hide.Sort
	}
	return w.T.Net.Parts[what]
}

// names are the choices of a part that is not written freely.
func (w *webbing) names(what string) map[string]string {
	t := w.T.Net
	return map[string]map[string]string{"tone": t.Tones, "care": t.Cares, "near": t.Near, "pron": w.T.Prons.Names, "circle": {string(desk.Life): t.Life, string(desk.Work): t.Work, string(desk.Unsorted): w.T.Hide.Unsorted, string(desk.Fans): t.Fans}}[what]
}

// orders are those choices in their order, without an audience where there is
// none.
func (w *webbing) orders(what string) []string {
	if what != "circle" {
		return ordered(what)
	}
	out := []string{string(desk.Life), string(desk.Work), string(desk.Unsorted)}
	if ui.Untrack(w.fans) {
		out = append(out, string(desk.Fans))
	}
	return out
}

func ordered(what string) []string {
	return map[string][]string{"tone": {"brief", "direct", "polite", "casual"}, "care": {"ask", "show"}, "near": {"yes", "no"}, "pron": {"he", "she", "they"}}[what]
}

// branch is a line of the organisation: a team, or somebody in it.
type branch struct {
	id, title string
	depth     int
	reports   int
	guess     bool // that they report to the one above
	free      bool // it is not known whom they report to
	lost      bool // the one they reported to left the company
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
	// Who left has no place in it.
	left := map[string]bool{}
	for _, k := range people {
		if k.Left != "" {
			left[side(k).Key] = true
		}
	}
	people = slices.DeleteFunc(slices.Clone(people), func(k desk.Known) bool { return k.Left != "" })
	led := slices.ContainsFunc(people, func(k desk.Known) bool { return side(k).Of("boss").To == "me" })
	if led || (desk.Side{Parts: me}).Of("boss").To != "" {
		people = append([]desk.Known{{ID: "me"}}, people...)
	}
	people = leadersFirst(people)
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
		up := side(k).Of("boss")
		out = append(out, branch{id: k.ID, depth: depth, reports: len(list), last: last, open: open, guess: up.To != "" && !up.Sure && !left[up.To], lost: left[up.To], free: left[up.To] || up.To == "" && k.Lead < 3})
		if !last && depth > 0 {
			open |= 1 << depth
		}
		for i, x := range list {
			walk(x, depth+1, i == len(list)-1, open)
		}
	}
	// First those whose boss left: they wait for an answer.
	lost := slices.DeleteFunc(slices.Clone(tops), func(k desk.Known) bool { return !left[side(k).Of("boss").To] })
	if len(lost) > 0 {
		out = append(out, branch{lost: true})
	}
	for i, k := range lost {
		walk(k, 1, i == len(lost)-1, 0)
	}
	tops = slices.DeleteFunc(tops, func(k desk.Known) bool { return left[side(k).Of("boss").To] })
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
		w.settle()
		w.scroll(func() {
			ui.Column().Children(func() {
				ui.For(of, func(b branch) string { return fmt.Sprint(b) }, w.limb)
			})
		})
	}, func() { nothing(icons.Users, t.Unsorted, "", nil) })
}

// limb is a line of the organisation, tied to the one above it.
func (w *webbing) limb(b branch) {
	if b.id == "" {
		if b.lost {
			b.title = w.T.Net.BossLeft
		}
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
				arm := (&ui.Path{}).MoveTo(middle(depth), r.Y+r.H/2).LineTo(r.X+r.W+6, r.Y+r.H/2)
				if b.guess {
					arm.Dash(0, 3, 3)
				}
				p.StrokePath(arm, 1.5, orbitInk)
			})
		}
		ui.ButtonBase().Label(name).OnClick(func() {
			if b.id == "me" {
				w.choose("")
			} else {
				w.choose(b.id)
			}
		}).Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Align(s.Center), s.Gap(10), s.Padding(0, 10), s.Radius(9), tintChange, s.Hover(s.Background(quiet)), w.chosenGround(b.id)).Children(func() {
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
				return dotted(out...)
			}).Style(s.FontSize(13), s.TextColor(s.Palette.TextMuted), s.Grow(1), s.MinWidth(0), oneLine)
			if b.reports > 0 {
				ui.Text(itoa(b.reports)).Tooltip(w.T.Net.Reports(b.reports)).Style(small, digits)
			}
		})
		if b.guess || b.free {
			ui.Row().Style(s.Align(s.Center), s.NoShrink(true), s.Padding(0, 0, 0, 6)).Children(func() { w.offer(b, name, now) })
		}
	})
}

// offer is whom somebody most likely reports to, for one click.
func (w *webbing) offer(b branch, name string, now func() desk.Known) {
	t := w.T.Net
	type choice struct{ key, to, name, why string }
	ui.DynamicOn(func() choice {
		x := find(now().Sides, func(x desk.Side) bool { return x.App == "lark" })
		if p := x.Of("boss"); p.To != "" && !w.gone(p.To) {
			return choice{x.Key, p.To, w.called(p.To), t.By[p.By]}
		}
		l := w.web().Org.Likely[x.Key]
		if len(l) == 0 || w.gone(l[0].To) || l[0].Why == "lately" || l[0].Why == "mate" {
			return choice{}
		}
		return choice{x.Key, l[0].To, w.called(l[0].To), t.Whys[l[0].Why](l[0].N)}
	}, func(c choice) {
		if c.to == "" || c.name == "" {
			return
		}
		do := func() { w.note(desk.Action{Do: desk.NoteSet, ID: c.key, Tag: "boss", Text: c.name, Person: c.to}) }
		if b.guess {
			iconButton(icons.Check, t.Confirm+" "+name+" → "+c.name, do).Tooltip(t.Perhaps + c.why).Disabled(w.locked)
			return
		}
		option("→ "+c.name+"?", name+" → "+c.name, false, do).Tooltip(c.why)
	})
}

// called is the name behind the key of an account.
func (w *webbing) called(key string) string {
	if key == "me" {
		return w.T.Net.Me
	}
	return w.owner(key).Name
}

// orphans asks who leads those now whose boss left, one question for all of
// them.
func (w *webbing) orphans() {
	t, l := w.T.Net, ui.Untrack(w.web).Org.Orphans
	if len(l) == 0 {
		return
	}
	q := l[0]
	name := func(key string) string { return ui.Untrack(func() string { return w.called(key) }) }
	set := func(to string) {
		// The new one may be among them.
		keys := slices.DeleteFunc(slices.Clone(q.Keys), func(k string) bool { return k == to })
		w.note(desk.Action{Do: desk.NoteSettle, ID: strings.Join(keys, ","), Person: to})
	}
	ui.Column().Style(s.Margin(0, 20, 6, 20), s.Padding(10, 10, 10, 14), s.Gap(8), s.Radius(10), s.Background(quiet), s.NoShrink(true)).Children(func() {
		ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
			w.portrait(q.Boss, name(q.Boss), false, 28)
			ui.Text(t.OrphanAsk(name(q.Boss), len(q.Keys))).Style(normal, s.Grow(1), s.MinWidth(0))
			if len(l) > 1 {
				ui.Text(t.MoreAsks(len(l)-1)).Style(small, s.NoWrap(true))
			}
		})
		ui.Row().Style(s.Wrap(true), s.Gap(8), s.Align(s.Center), s.Padding(0, 0, 0, 38)).Children(func() {
			for _, to := range q.To {
				if to := to; name(to) != "" {
					w.candidate(to, name(to), func() { set(to) })
				}
			}
			button(t.DontKnow, nil, bare, func() {
				w.note(desk.Action{Do: desk.NoteSet, ID: strings.Join(q.Keys, ","), Tag: "boss"})
			}).Disabled(w.locked)
		})
	})
}

// candidate is a person to pick, with the picture.
func (w *webbing) candidate(key, name string, do func()) {
	ui.ButtonBase().Label(name).Disabled(w.locked).OnClick(do).Style(s.Height(34), s.Padding(0, 12, 0, 4), s.Gap(7), s.Align(s.Center), s.Radius(17), s.BorderWidth(1), s.BorderColor(s.Palette.BorderStrong), s.Background(paper), s.Hover(s.Background(s.Palette.SurfaceHover))).Children(func() {
		w.portrait(key, name, false, 26)
		ui.Text(name).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.NoWrap(true))
	})
}

// settle asks one question about several at once: the one about most first.
func (w *webbing) settle() {
	t := w.T.Net
	ui.DynamicOn(func() string { return fmt.Sprint(w.web().Org.Orphans) }, func(string) { w.orphans() })
	type question struct {
		boss, team, keys string
		more             int
	}
	ui.DynamicOn(func() question {
		l := w.web().Org.Asks
		if len(l) == 0 || len(w.web().Org.Orphans) > 0 {
			return question{}
		}
		return question{l[0].Boss, l[0].Team, strings.Join(l[0].Keys, ","), len(l) - 1}
	}, func(q question) {
		if q.boss == "" {
			return
		}
		keys, boss := strings.Split(q.keys, ","), ui.Untrack(func() string { return w.called(q.boss) })
		text := t.SettleLeads(boss, len(keys))
		if q.team != "" {
			text = t.SettleTeam(q.team, boss, len(keys))
		}
		some, out := ui.NewSignal(false), ui.NewSignalFunc(map[string]bool{}, nil)
		answer := func() {
			var yes, no []string
			for _, k := range keys {
				if out.Peek()[k] {
					no = append(no, k)
				} else {
					yes = append(yes, k)
				}
			}
			w.note(desk.Action{Do: desk.NoteSettle, ID: strings.Join(yes, ","), Text: strings.Join(no, ","), Person: q.boss})
		}
		ui.Column().Style(s.Margin(0, 20, 6, 20), s.Padding(8, 10, 8, 14), s.Gap(8), s.Radius(10), s.Background(quiet), s.NoShrink(true)).Children(func() {
			ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
				w.portrait(q.boss, boss, false, 28)
				ui.Text(text).Style(normal, s.Grow(1), s.MinWidth(0))
				if q.more > 0 {
					ui.Text(t.MoreAsks(q.more)).Style(small, s.NoWrap(true))
				}
				ui.Show(func() bool { return !some.Get() }, func() {
					ui.Row().Style(s.Gap(8)).Children(func() {
						button(t.NotAll, nil, plain, func() { some.Set(true) }).Disabled(w.locked)
						button(t.AllRight, nil, primary, answer).Disabled(w.locked)
					})
				}, func() {
					ui.DynamicOn(func() int { return len(keys) - len(out.Get()) }, func(n int) {
						button(t.SettleN(n), nil, primary, answer).Disabled(w.locked)
					})
				})
			})
			ui.Show(some.Get, func() {
				ui.Row().Style(s.Wrap(true), s.Gap(6), s.Padding(0, 0, 4, 0)).Children(func() {
					for _, k := range keys {
						name := ui.Untrack(func() string { return w.called(k) })
						off := func() bool { return out.Get()[k] }
						ui.ButtonBase().Label(name).OnClick(func() {
							next := map[string]bool{}
							for x := range out.Peek() {
								next[x] = true
							}
							if next[k] {
								delete(next, k)
							} else {
								next[k] = true
							}
							out.Set(next)
						}).Style(s.Height(32), s.Padding(0, 10, 0, 4), s.Gap(6), s.Align(s.Center), s.Radius(16), s.Background(paper), s.Opacity(func() float32 {
							if off() {
								return .45
							}
							return 1
						})).Children(func() {
							w.portrait(k, name, false, 24)
							ui.Text(name).Style(s.FontSize(12.5), s.NoWrap(true))
							ui.DynamicOn(off, func(off bool) {
								icon := icons.Check
								if off {
									icon = icons.X
								}
								ui.Icon(icon).Style(s.Width(13), s.Height(13), s.TextColor(gray))
							})
						})
					}
				})
			})
		})
	})
}
