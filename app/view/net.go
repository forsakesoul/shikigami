package view

import (
	"cmp"
	"context"
	"fmt"
	"math"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// The colors of the circles. Their names are always beside them.
var circleInk = map[desk.Circle]tone{
	desk.Work: toneAccent,
	desk.Life: {s.LightDark(s.Hex("#a03c66"), s.Hex("#f0aac6")), s.LightDark(s.Hex("#f8e6ed"), s.Hex("#4a2b39"))},
	desk.Fans: {s.LightDark(s.Hex("#6a4fa8"), s.Hex("#c9b6f7")), s.LightDark(s.Hex("#eee8fa"), s.Hex("#392f55"))},
}
var circles = []desk.Circle{"", desk.Work, desk.Life, desk.Fans}

// webbing is what the page of people keeps while it shows.
type webbing struct {
	*Model
	circle *ui.Signal[int]
	query  *ui.Signal[string]
	chosen *ui.Signal[string]          // the ID of the person whose card shows
	picked *ui.Signal[map[string]bool] // by ID, to change together
	edit   *ui.Signal[string]          // the part that is being written: key|what
}

func (m *Model) net() {
	w := &webbing{m, ui.NewSignal(0), ui.NewSignal(""), ui.NewSignal(m.openCard), ui.NewSignalFunc(map[string]bool{}, nil), ui.NewSignal("")}
	m.openCard = ""
	t := m.T.Net
	column(m.T.People, func() { ui.Segmented(m.peopleTab, t.Graph, t.List, t.Org, t.Sessions, t.Sources).Label(m.T.People) })
	ui.DynamicOn(func() bool { return m.peopleTab.Get() == 4 }, func(rules bool) {
		if rules {
			sheet(func() {
				w.sources()
				m.tagRules()
			})
			return
		}
		ui.Row().Style(s.Grow(1), s.MinHeight(0), s.Align(s.Stretch)).Children(func() {
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.ScrollView().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
					ui.Column().Style(s.Width(s.Fill), s.MaxWidth(960), s.AlignSelf(s.Center), s.Padding(4, 20, 32, 20), s.Gap(14)).Children(func() {
						ui.Show(func() bool { return m.peopleTab.Get() != 3 }, w.top)
						ui.DynamicOn(m.peopleTab.Get, func(tab int) {
							if tab == 3 {
								w.sessions()
								return
							}
							ui.Show(func() bool { return len(w.shown()) > 0 }, func() {
								switch tab {
								case 1:
									w.list()
								case 2:
									w.org()
								default:
									w.graph()
								}
							}, func() {
								if ui.Untrack(func() bool { return len(m.web().People) == 0 }) {
									nothing(icons.Users, t.None, t.NoneSub, nil)
								} else {
									nothing(icons.Users, m.T.NoMatch, "", nil)
								}
							})
						})
						ui.Show(func() bool { n := m.web(); return m.peopleTab.Get() != 3 && (n.Whole || !n.Back.IsZero()) }, func() {
							ui.Text(func() string {
								if n := m.web(); !n.Whole {
									return t.Back(n.Back)
								}
								return t.Whole
							}).Style(small, s.Padding(0, 4))
						})
					})
				})
			})
			ui.DynamicOn(func() string { return w.person(w.chosen.Get()).ID }, func(id string) {
				if id != "" {
					rule()
					w.card(id)
				}
			})
		})
	})
}

// web is never nil, as mailbox.
func (m *Model) web() desk.Net {
	if n := m.snap.Get().Net; n != nil {
		return *n
	}
	return desk.Net{}
}

func (w *webbing) person(id string) desk.Known {
	return find(w.web().People, func(k desk.Known) bool { return k.ID == id })
}

func (w *webbing) in() desk.Circle { return circles[w.circle.Get()] }

// shown are the people of the circle that match what is looked for.
func (w *webbing) shown() []desk.Known {
	c, q := w.in(), w.query.Get()
	return slices.DeleteFunc(slices.Clone(w.web().People), func(k desk.Known) bool {
		if !k.In(c) {
			return true
		}
		return !matches(k.Name, q) && !slices.ContainsFunc(k.Sides, func(x desk.Side) bool {
			return matches(x.Name, q) || slices.ContainsFunc(x.Parts, func(p desk.Part) bool { return matches(p.Text, q) }) || slices.ContainsFunc(x.Tags, func(g desk.Tag) bool { return matches(g.Text, q) })
		})
	})
}

// note carries out a change, and offers to take it back.
func (m *Model) note(a desk.Action) {
	if m.locked.Peek() {
		m.fail(desk.ErrReadOnly)
		return
	}
	t := m.T.Net
	go func() {
		got, err := m.svc.Note(context.Background(), a)
		m.post(func() {
			if err != nil {
				m.undone.Update(func(n int) int { return n + 1 })
				m.fail(err)
				return
			}
			title := t.Noted
			switch {
			case a.Do == desk.NoteLearn && a.Text == "on":
				title = t.StudyOn
			case a.Do == desk.NoteLearn:
				title = t.StudyOff
			case a.Do == desk.NoteRewrite:
				title = t.Rewriting
			case a.Do == desk.NoteUndo:
				title = t.Undone
			case len(got.Unclear) > 0 && len(got.Noted) == 0:
				title = t.Unclear(strings.Join(got.Unclear, " / "))
			case len(got.Noted) > 0:
				title = t.NotedN(len(got.Noted))
				if len(got.Unclear) > 0 {
					title += " · " + t.Unclear(strings.Join(got.Unclear, " / "))
				}
			}
			x := ui.Toast{Title: title}
			if got.Undo != "" {
				x.Action, x.OnAction = m.T.Undo, func() { m.note(desk.Action{Do: desk.NoteUndo, ID: got.Undo}) }
			}
			m.say(x)
		})
	}()
}

func (w *webbing) top() {
	t := w.T.Net
	say := ui.NewSignal("")
	send := func() {
		if v := strings.TrimSpace(say.Peek()); v != "" {
			w.note(desk.Action{Do: desk.NoteSay, Text: v})
			say.Set("")
		}
	}
	ui.TextInput(say).Placeholder(t.Say).OnSubmit(send).Label(t.Say).Disabled(w.locked).Style(s.Width(s.Fill), s.Height(36), s.FontSize(13))
	// While the chats are read for the first time, something should move.
	ui.Show(func() bool { l := w.snap.Get().Learning; return l.On && l.Total > 0 }, func() {
		ui.Text(func() string {
			l := w.snap.Get().Learning
			known, all := w.progress()
			return dotted(t.Progress(known, all), w.T.Reading(l.Done, l.Total))
		}).Style(small, s.Padding(0, 4))
	})
	ui.For(func() []desk.Alike { return w.web().Asks }, func(x desk.Alike) string { return x.A + "|" + x.B }, func(x desk.Alike) {
		ui.Row().Style(s.Padding(8, 10, 8, 14), s.Gap(8), s.Radius(10), s.Background(amberTint), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Text(t.Same(t.Apps[appOf(x.A)], x.Name, t.Apps[appOf(x.B)], x.Other)).Style(small, s.TextColor(s.Palette.Text), s.Grow(1), s.MinWidth(0))
			button(t.Yes, nil, plain, func() { w.note(desk.Action{Do: desk.NoteLink, ID: x.A, Person: x.B}) }).Label(t.Yes + " " + x.Name).Disabled(w.locked)
			button(t.No, nil, bare, func() { w.note(desk.Action{Do: desk.NotePart, ID: x.A, Person: x.B}) }).Label(t.No + " " + x.Name).Disabled(w.locked)
		})
	})
	ui.Row().Style(s.Gap(10), s.Wrap(true), s.NoShrink(true)).Children(func() {
		ui.Segmented(w.circle, t.All, t.Work, t.Life, t.Fans).Label(t.All)
		ui.SearchField(w.query).Placeholder(t.Search).Label(t.Search).Style(s.Height(30), s.Grow(1), s.MinWidth(180))
	})
}

// progress is about how many of those from work something is noted.
func (w *webbing) progress() (known, all int) {
	for _, k := range w.web().People {
		for _, x := range k.Sides {
			if x.Circle != desk.Work {
				continue
			}
			all++
			if len(x.Parts)+len(x.Duties)+len(x.Tags) > 0 {
				known++
			}
			break
		}
	}
	return known, all
}

// basis is what a message to somebody is written by: where they are, and how
// the user writes to them.
func (m *Model) basis(key string) string {
	t, x := m.T.Net, find(m.web().People, func(k desk.Known) bool { return k.Side(key).Key != "" }).Side(key)
	var out []string
	for _, what := range []string{"title", "city", "near", "tone"} {
		p := x.Of(what)
		if p.Text == "" {
			continue
		}
		text := cmp.Or(map[string]map[string]string{"tone": t.Tones, "near": t.Place}[what][p.Text], p.Text)
		if !p.Sure {
			text = m.T.Guessed(text)
		}
		out = append(out, text)
	}
	if len(out) == 0 {
		return t.WrittenBy + t.WrittenNone
	}
	return t.WrittenBy + dotted(out...)
}

// writtenBy is that line under a message that waits, with the way to change
// it and to have the message written anew.
func (m *Model) writtenBy(a desk.Ask) {
	t := m.T.Net
	ui.Row().Style(s.Padding(0, 16, 12, 60), s.Gap(4), s.Margin(-6, 0, 0, 0)).Children(func() {
		ui.ButtonBase().Label(t.SeeCard).Tooltip(t.SeeCard).OnClick(func() {
			m.openCard = find(m.web().People, func(k desk.Known) bool { return k.Side(a.Who).Key != "" }).ID
			m.peopleTab.Set(0)
			m.Go(pagePeople)
		}).Style(s.MinWidth(0), s.Padding(3, 6), s.Radius(6), s.Hover(s.Background(quiet))).Children(func() {
			ui.Text(func() string { return m.basis(a.Who) }).Style(small, oneLine)
		})
		button(t.Rewrite, nil, bare, func() { m.note(desk.Action{Do: desk.NoteRewrite, ID: a.ID}) }).Disabled(m.locked)
	})
}

// appOf is the platform of an account's key.
func appOf(key string) string {
	if app, _, ok := strings.Cut(key, ":"); ok {
		return app
	}
	return "lark"
}

// about is somebody in one line: only of the circle that shows.
func (w *webbing) about(k desk.Known) string {
	c, t := w.in(), w.T.Net
	var out []string
	for _, x := range k.Sides {
		if c != "" && x.Circle != c {
			continue
		}
		for _, what := range []string{"relation", "title", "team", "city"} {
			if p := x.Of(what); p.Text != "" && !slices.Contains(out, p.Text) {
				if !p.Sure {
					p.Text = w.T.Guessed(p.Text)
				}
				out = append(out, p.Text)
			}
		}
	}
	if len(out) == 0 {
		return t.Known
	}
	return dotted(out...)
}

func (w *webbing) degree(k desk.Known) string {
	t := w.T.Net
	via := w.person(k.Via).Name
	switch {
	case k.Degree == 1:
		return t.Direct
	case via == "":
		return t.Second
	case k.Why == "boss":
		return t.ViaBoss(via)
	}
	return t.ViaChats(via, k.Shared)
}

// spot is somebody's place in the graph, in percent of it.
type spot struct {
	k    desk.Known
	x, y float32
	size float32
}

const (
	inner, outer = 9, 16
	graphHeight  = 520
)

// places puts those the user knows around the middle, by circle, and the
// others outside of them, near the one they are known through.
func places(people []desk.Known) (out []spot, left int) {
	order := func(k desk.Known) int {
		if len(k.Sides) == 0 {
			return 0
		}
		return slices.Index(circles, k.Sides[0].Circle)
	}
	var near, far []desk.Known
	for _, k := range people {
		if k.Degree == 1 && len(near) < inner {
			near = append(near, k)
		} else if len(far) < outer {
			far = append(far, k)
		} else {
			left++
		}
	}
	slices.SortStableFunc(near, func(a, b desk.Known) int { return cmp.Compare(order(a), order(b)) })
	ring := func(list []desk.Known, rx, ry, turn float64, size float32) {
		for i, k := range list {
			a := -math.Pi/2 + turn + 2*math.Pi*float64(i)/float64(len(list))
			out = append(out, spot{k, float32(50 + rx*math.Cos(a)), float32(48 + ry*math.Sin(a)), size})
		}
	}
	ring(near, 22, 25, 0, 38)
	at := func(k desk.Known) int {
		if i := slices.IndexFunc(near, func(x desk.Known) bool { return x.ID == k.Via }); i >= 0 {
			return i
		}
		return len(near)
	}
	slices.SortStableFunc(far, func(a, b desk.Known) int { return cmp.Compare(at(a), at(b)) })
	ring(far, 37, 42, math.Pi/float64(max(1, len(far))), 28)
	return out, left
}

func (w *webbing) graph() {
	t := w.T.Net
	// Drawn anew when somebody comes, goes or changes.
	ui.DynamicOn(func() string {
		var b strings.Builder
		for _, k := range w.shown() {
			fmt.Fprint(&b, k.ID, k.Name, k.Degree, k.Via, len(k.Sides), ";")
		}
		return b.String()
	}, func(string) {
		people := ui.Untrack(w.shown)
		spots, left := places(people)
		by := map[string]spot{}
		for _, x := range spots {
			by[x.k.ID] = x
		}
		// The one chosen, and those next to them, stay bright.
		bright := func(id string) bool {
			c := w.chosen.Get()
			if _, ok := by[c]; !ok || id == c {
				return true
			}
			return by[c].k.Via == id || by[id].k.Via == c
		}
		ui.Column().Style(card, s.Position(s.Relative), s.Height(graphHeight), s.NoShrink(true)).Children(func() {
			lines := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill))
			lines.Draw(func(p *ui.Painter, r ui.Rect) {
				c := w.chosen.Peek()
				to := func(x, y float32) (float32, float32) { return r.X + r.W*x/100, r.Y + r.H*y/100 }
				draw := func(x0, y0 float32, b spot, dash bool, ink s.Color, on bool) {
					ax, ay := to(x0, y0)
					bx, by := to(b.x, b.y)
					path := (&ui.Path{}).MoveTo(ax, ay).LineTo(bx, by)
					if dash {
						path.Dash(0, 4, 4)
					}
					if !on {
						ink = hairline
					}
					p.StrokePath(path, 1.25, ink)
				}
				_, some := by[c]
				for _, x := range spots {
					ink := gray
					if len(x.k.Sides) > 0 {
						ink = circleInk[x.k.Sides[0].Circle].ink
					}
					if x.k.Degree == 1 {
						draw(50, 48, x, false, ink, !some || x.k.ID == c || by[c].k.Via == x.k.ID)
					} else if v, ok := by[x.k.Via]; ok {
						draw(v.x, v.y, x, true, gray, !some || x.k.ID == c || v.k.ID == c)
					}
				}
			})
			ui.Watch(w.chosen.Get, func(string, string) { lines.Repaint() })
			put := func(x, y float32) s.Attr {
				return s.Of(s.Position(s.Absolute), s.Left(s.Percent(x)), s.Top(s.Percent(y)))
			}
			ui.Column().Style(put(50, 48), s.Pose(s.Transform{XPercent: -50, YPercent: -50}), s.Width(48), s.Height(48), s.Radius(24), s.Background(accent), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				ui.Text(t.Me).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(cardColor), s.NoWrap(true))
			})
			for _, x := range spots {
				id := x.k.ID
				ui.ButtonBase().Label(x.k.Name).Tooltip(dotted(ui.Untrack(func() string { return w.about(x.k) }), ui.Untrack(func() string { return w.degree(x.k) }))).
					Style(put(x.x, x.y), s.Pose(s.Transform{XPercent: -50, Y: -x.size/2 - 4}), s.Direction(s.Vertical), s.Align(s.Center), s.Gap(2), s.Width(84), s.Padding(4, 2), s.Radius(10), s.Hover(s.Background(quiet)),
						s.Background(func() s.Color {
							if w.chosen.Get() == id {
								return chosenRow
							}
							return s.Transparent
						}), s.Opacity(func() float32 {
							if bright(id) {
								return 1
							}
							return 0.35
						})).
					OnClick(func() { w.choose(id) }).Children(func() {
					ring := gray
					if len(x.k.Sides) > 0 {
						ring = circleInk[x.k.Sides[0].Circle].ink
					}
					// Its own ground keeps the lines from showing through.
					ui.Box().Style(s.Radius(x.size), s.Background(cardColor), s.BorderWidth(1.5), s.BorderColor(ring), s.Padding(2), s.NoShrink(true)).Children(func() { face(x.k.Name, false, x.size-7) })
					ui.Text(x.k.Name).Style(s.FontSize(11.5), s.LineHeight(1.35), s.MaxWidth(80), oneLine)
				})
			}
		})
		more := ""
		if n := left + ui.Untrack(func() int { return w.web().Hidden }); n > 0 {
			more = t.More(n)
		}
		ui.Row().Style(s.Gap(12), s.Wrap(true), s.Padding(0, 4), s.NoShrink(true)).Children(func() {
			for _, c := range circles[1:] {
				ui.Row().Style(s.Gap(5), s.NoShrink(true), s.Align(s.Center)).Children(func() {
					ui.Box().Style(s.Width(8), s.Height(8), s.Radius(4), s.Background(circleInk[c].ink))
					ui.Text(w.circleName(c)).Style(small, s.NoWrap(true))
				})
			}
			ui.Text(dotted(t.Legend, more)).Style(small, s.Grow(1), s.MinWidth(240))
		})
	})
}

func (w *webbing) circleName(c desk.Circle) string {
	return map[desk.Circle]string{"": w.T.Net.All, desk.Work: w.T.Net.Work, desk.Life: w.T.Net.Life, desk.Fans: w.T.Net.Fans}[c]
}

func (w *webbing) choose(id string) {
	w.edit.Set("")
	if w.chosen.Peek() == id {
		id = ""
	}
	w.chosen.Set(id)
}

// brief is a row with somebody, which opens the card.
func (w *webbing) brief(id string, indent float32, before func()) {
	now := func() desk.Known { return w.person(id) }
	name := ui.Untrack(now).Name
	ui.Row().Style(s.Padding(0, 8, 0, 8+indent), s.Gap(4), s.Background(func() s.Color {
		if w.chosen.Get() == id {
			return chosenRow
		}
		return s.Transparent
	})).Children(func() {
		if before != nil {
			before()
		}
		ui.ButtonBase().Label(name).OnClick(func() { w.choose(id) }).
			Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Align(s.Center), s.Gap(10), s.Padding(8), s.Radius(8), s.Hover(s.Background(quiet))).Children(func() {
			face(name, false, 30)
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(func() string { return now().Name }).Style(strong, oneLine)
				ui.Text(func() string { return w.about(now()) }).Style(small, oneLine)
			})
			ui.For(func() []desk.Circle {
				var out []desk.Circle
				for _, x := range now().Sides {
					if !slices.Contains(out, x.Circle) {
						out = append(out, x.Circle)
					}
				}
				return out
			}, func(c desk.Circle) desk.Circle { return c }, func(c desk.Circle) { pill(w.circleName(c), circleInk[c]) })
		})
	})
}

func (w *webbing) list() {
	ids := func() []string {
		var out []string
		for _, k := range w.shown() {
			out = append(out, k.ID)
		}
		return out
	}
	ui.Show(func() bool { return len(w.picked.Get()) > 0 }, w.together)
	ui.Column().Style(card).Children(func() {
		ui.For(ids, func(id string) string { return id }, func(id string) {
			between(func() bool { l := ids(); return len(l) == 0 || l[0] == id })
			w.brief(id, 0, func() {
				on := ui.NewSignal(ui.Untrack(func() bool { return w.picked.Get()[id] }))
				ui.Watch(func() bool { return w.picked.Get()[id] }, func(v, _ bool) { on.Set(v) })
				ui.Checkbox(on, "").Label(w.T.Net.SetFor + " " + ui.Untrack(func() string { return w.person(id).Name })).OnChange(func() {
					next := map[string]bool{}
					for k := range w.picked.Peek() {
						next[k] = true
					}
					if delete(next, id); on.Peek() {
						next[id] = true
					}
					w.picked.Set(next)
				})
			})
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
	ui.Row().Style(card, s.Direction(s.Horizontal), s.Padding(10, 14), s.Gap(8), s.Align(s.Center), s.NoShrink(true)).Children(func() {
		ui.Text(func() string { return t.Chosen(len(keys())) }).Style(strong, s.NoWrap(true), s.NoShrink(true))
		ui.SelectNamed(what, []string{"team", "city", "office", "near", "tone", "care"}, func(x string) string { return t.Parts[x] }).Label(t.SetFor).Style(s.Width(150))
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
}

// tree is who reports to whom; those of whom only the team is known come
// under it, and the others last.
func tree(people []desk.Known, unsorted string) []branch {
	by, under := map[string]desk.Known{}, map[string][]desk.Known{}
	side := func(k desk.Known) desk.Side { return find(k.Sides, func(x desk.Side) bool { return x.App == "lark" }) }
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
	var walk func(k desk.Known, depth int)
	walk = func(k desk.Known, depth int) {
		if done[k.ID] {
			return
		}
		done[k.ID] = true
		key := side(k).Key
		out = append(out, branch{id: k.ID, depth: depth, reports: len(under[key])})
		for _, x := range under[key] {
			walk(x, depth+1)
		}
	}
	teams, alone := []string{}, map[string][]desk.Known{}
	for _, k := range tops {
		if len(under[side(k).Key]) > 0 {
			walk(k, 0)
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
			walk(k, 0)
		}
	}
	slices.Sort(teams)
	if len(alone[""]) > 0 {
		teams = append(teams, "")
	}
	for _, team := range teams {
		out = append(out, branch{title: cmp.Or(team, unsorted)})
		for _, k := range alone[team] {
			walk(k, 1)
		}
	}
	return out
}

func (w *webbing) org() {
	t := w.T.Net
	of := func() []branch { return tree(w.shown(), t.Unsorted) }
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		ui.Column().Style(card, s.Padding(6, 0)).Children(func() {
			ui.For(of, func(b branch) string { return fmt.Sprint(b) }, func(b branch) {
				if b.id == "" {
					ui.Box().Style(s.Padding(10, 16, 4, 16)).Children(func() { caption(b.title) })
					return
				}
				w.brief(b.id, float32(min(b.depth, 6))*22, func() {
					e := ui.Box().Style(s.Width(22), s.NoShrink(true), s.Align(s.Center))
					if b.reports > 0 {
						e.Tooltip(t.Reports(b.reports)).Children(func() { ui.Text(itoa(b.reports)).Style(small, digits) })
					}
				})
			})
		})
	}, func() { nothing(icons.Users, t.Unsorted, "", nil) })
}

// card is everything about one person, each circle for itself.
func (w *webbing) card(id string) {
	t := w.T.Net
	now := func() desk.Known { return w.person(id) }
	ui.Column().Style(s.Width(312), s.NoShrink(true), s.Background(cardColor)).Children(func() {
		ui.Row().Style(s.Padding(14, 12, 12, 16), s.Gap(10), s.NoShrink(true)).Children(func() {
			face(ui.Untrack(now).Name, false, 40)
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(func() string { return now().Name }).Style(heading, oneLine).Selectable()
				ui.Text(func() string { return w.degree(now()) }).Style(small)
			})
			iconButton(icons.X, t.Close, func() { w.choose(id) })
		})
		line()
		ui.ScrollView().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
			ui.Column().Style(s.Width(s.Fill), s.Padding(14, 16, 28, 16), s.Gap(20)).Children(func() {
				ui.For(func() []string {
					var out []string
					for _, x := range now().Sides {
						out = append(out, x.Key)
					}
					return out
				}, func(k string) string { return k }, func(k string) { w.side(func() desk.Side { return now().Side(k) }) })
				w.accounts(now)
			})
		})
	})
}

func (w *webbing) side(now func() desk.Side) {
	t, x := w.T.Net, ui.Untrack(now)
	ui.Column().Style(s.Gap(4), s.NoShrink(true)).Children(func() {
		ui.Row().Style(s.Gap(8), s.Margin(0, 0, 4, 0)).Children(func() {
			ui.DynamicOn(func() desk.Circle { return now().Circle }, func(c desk.Circle) { pill(w.circleName(c), circleInk[c]) })
			ui.Text(cmp.Or(t.Apps[x.App], x.App)).Style(small, s.Grow(1), s.MinWidth(0), oneLine)
			if x.App != "lark" {
				ui.DynamicOn(func() desk.Circle { return now().Circle }, func(c desk.Circle) {
					to, label := desk.Fans, t.ToFans
					if c == desk.Fans {
						to, label = desk.Life, t.ToLife
					}
					button(label, nil, bare, func() { w.note(desk.Action{Do: desk.NoteMove, ID: x.Key, Tag: string(to)}) }).Disabled(w.locked)
				})
			}
		})
		whats := []string{"relation", "city", "met", "about", "tone"}
		if x.App == "lark" {
			whats = []string{"title", "team", "boss", "city", "office", "near", "tone", "care"}
		}
		for _, what := range whats {
			w.part(x.Key, what, func() desk.Part { return now().Of(what) })
		}
		ui.Show(func() bool { return len(now().Duties) > 0 }, func() {
			ui.Row().Style(s.Gap(8), s.Align(s.Start), s.Padding(4, 0)).Children(func() {
				ui.Text(t.Duties).Style(small, s.Width(92), s.NoShrink(true))
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2), s.Padding(0, 6)).Children(func() {
					ui.For(func() []desk.Duty { return now().Duties }, func(d desk.Duty) string { return fmt.Sprint(d) }, func(d desk.Duty) {
						text := d.Text
						if !d.Sure {
							text = w.T.Guessed(text)
						}
						ui.Text(text).Style(s.FontSize(12.5), s.LineHeight(1.5)).Selectable()
					})
				})
			})
		})
		w.trust(x)
		ui.Show(func() bool { return now().Learn != nil }, func() {
			ui.Row().Style(s.Gap(8), s.Padding(2, 0)).Children(func() {
				ui.Text(t.Study).Style(small, s.Grow(1), s.MinWidth(0))
				w.study(now)
			})
			ui.Text(t.StudySub).Style(small)
		})
		if x.App == "lark" {
			ui.Text(t.Work2).Style(small, s.Margin(4, 0, 0, 0))
		} else {
			ui.Text(t.Apart).Style(small, s.Margin(4, 0, 0, 0))
		}
	})
}

// trust is the tags and the trust that on-call goes by, as before this page.
func (w *webbing) trust(x desk.Side) {
	id := strings.TrimPrefix(x.Key, "wechat:")
	now := func() desk.Contact { return w.contactOf(id) }
	ui.Show(func() bool { return now().ID != "" }, func() {
		c := ui.Untrack(now)
		ui.Row().Style(s.Gap(6), s.Wrap(true), s.Padding(4, 0)).Children(func() {
			ui.For(func() []desk.Tag { return now().Tags }, func(g desk.Tag) string { return fmt.Sprint(g) }, w.chip)
			if c.App == desk.Lark {
				button(w.T.Tags, icons.Tag, bare, nil).Disabled(w.locked).Label(w.T.Tags + " " + c.Name).Menu(func(menu *ui.Menu) {
					has := ui.Untrack(now).Tags
					for _, tag := range w.tags() {
						g := find(has, func(y desk.Tag) bool { return y.Text == tag })
						do := desk.Action{Do: desk.AddTag, ID: c.ID, App: c.App, Name: c.Name, Tag: tag}
						if g.Sure {
							do = desk.Action{Do: desk.Wrong, ID: g.ID}
						} else if g.ID != "" {
							do = desk.Action{Do: desk.Right, ID: g.ID}
						}
						menu.Item(tag).Checked(g.Sure).OnClick(func() { w.Do(do) })
					}
				})
			}
		})
		ui.Row().Style(s.Gap(8), s.Padding(2, 0)).Children(func() {
			ui.Text(w.T.TrustPerson).Style(small, s.Grow(1))
			w.toggle(w.T.TrustPerson+" "+c.Name, func() bool { return now().Trusted }, func(on bool) {
				do := desk.Distrust
				if on {
					do = desk.Trust
				}
				w.Do(desk.Action{Do: do, ID: c.ID, App: c.App, Name: c.Name})
			})
		})
	})
}

// part is one thing about somebody. A click changes it; a guess can be
// confirmed as it is.
func (w *webbing) part(key, what string, now func() desk.Part) {
	t, label := w.T.Net, w.T.Net.Parts[what]
	set := func(text, boss string) {
		w.edit.Set("")
		w.note(desk.Action{Do: desk.NoteSet, ID: key, Tag: what, Text: text, Person: boss})
	}
	ui.Row().Style(s.Gap(8), s.MinHeight(30), s.Align(s.Center)).Children(func() {
		ui.Text(label).Style(small, s.Width(92), s.NoShrink(true))
		names := w.names(what)
		words := func(p desk.Part) string { return cmp.Or(names[p.Text], p.Text) }
		ui.DynamicOn(func() string { return fmt.Sprint(w.edit.Get() == key+"|"+what, now()) }, func(string) {
			p := ui.Untrack(now)
			if ui.Untrack(w.edit.Get) == key+"|"+what {
				v := ui.NewSignal(words(p))
				ui.TextInput(v).Placeholder(label).OnSubmit(func() { set(strings.TrimSpace(v.Peek()), "") }).Label(label).
					Style(s.Grow(1), s.MinWidth(0), s.Height(28), s.FontSize(12.5)).Focus()
				iconButton(icons.Check, t.Apply, func() { set(strings.TrimSpace(v.Peek()), "") })
				return
			}
			text, ink := words(p), s.Color(s.Palette.Text)
			if text == "" {
				text, ink = t.Add, gray
				if names != nil {
					text = t.NotSet
				}
			} else if !p.Sure {
				text, ink = w.T.Guessed(text), gray
			}
			b := ui.ButtonBase().Label(label+" "+text).Disabled(w.locked).
				Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Padding(3, 6), s.Radius(6), s.Hover(s.Background(quiet)))
			b.Children(func() { ui.Text(text).Style(s.FontSize(12.5), s.LineHeight(1.5), s.TextColor(ink), oneLine) })
			switch {
			case what == "boss":
				b.Menu(func(menu *ui.Menu) {
					menu.Item(t.Me).Checked(p.To == "me").OnClick(func() { set(t.Me, "me") })
					n := 0
					for _, k := range ui.Untrack(w.web).People {
						for _, x := range k.Sides {
							if x.App == "lark" && x.Key != key && n < 40 {
								n++
								menu.Item(x.Name).Checked(p.To == x.Key).OnClick(func() { set(x.Name, x.Key) })
							}
						}
					}
					if p.Text != "" {
						menu.Separator()
						menu.Item(t.Clear).OnClick(func() { set("", "") })
					}
				})
			case names != nil:
				b.Menu(func(menu *ui.Menu) {
					for _, v := range ordered(what) {
						menu.Item(names[v]).Checked(p.Text == v).OnClick(func() { set(v, "") })
					}
					menu.Separator()
					if what == "tone" {
						menu.Item(w.T.Net.HowTo + "…").OnClick(func() { w.edit.Set(key + "|" + what) })
					}
					if p.Text != "" {
						menu.Item(t.Clear).OnClick(func() { set("", "") })
					}
				})
			default:
				b.OnClick(func() { w.edit.Set(key + "|" + what) })
			}
			if p.Text != "" && !p.Sure {
				iconButton(icons.Check, t.Confirm+" "+label, func() { set(p.Text, p.To) }).Disabled(w.locked)
			}
		})
	})
}

func (w *webbing) accounts(now func() desk.Known) {
	t := w.T.Net
	ui.Column().Style(s.Gap(4), s.NoShrink(true)).Children(func() {
		caption(t.Accounts)
		ui.For(func() []desk.Handle { return now().Accounts }, func(h desk.Handle) string { return fmt.Sprint(h, len(now().Accounts)) }, func(h desk.Handle) {
			ui.Row().Style(s.Gap(8), s.MinHeight(30)).Children(func() {
				ui.Text(t.Apps[h.App]).Style(small, s.Width(92), s.NoShrink(true))
				ui.Text(h.Name).Style(s.FontSize(12.5), s.Grow(1), s.MinWidth(0), s.Padding(0, 6), oneLine).Selectable()
				if len(ui.Untrack(now).Accounts) > 1 {
					button(t.Unlink, nil, bare, func() { w.note(desk.Action{Do: desk.NoteUnlink, ID: h.Key}) }).Label(t.Unlink + " " + t.Apps[h.App]).Disabled(w.locked)
				}
			})
		})
		app, name := ui.NewSignal("wechat"), ui.NewSignal("")
		send := func() {
			if v := strings.TrimSpace(name.Peek()); v != "" {
				w.note(desk.Action{Do: desk.NoteLink, ID: ui.Untrack(now).Accounts[0].Key, Tag: app.Peek(), Text: v})
				name.Set("")
			}
		}
		ui.Text(t.Link).Style(small, s.Margin(6, 0, 0, 0))
		ui.Row().Style(s.Gap(6)).Children(func() {
			ui.SelectNamed(app, []string{"wechat", "douyin", "xiaohongshu", "weibo", "discord", "github", "mail"}, func(x string) string { return t.Apps[x] }).Label(t.Accounts).Disabled(w.locked).Style(s.Width(104))
			ui.TextInput(name).Placeholder(t.LinkName).OnSubmit(send).Label(t.LinkName).Disabled(w.locked).Style(s.Grow(1), s.MinWidth(0), s.Height(30), s.FontSize(12.5))
			iconButton(icons.Plus, t.Link, send).Disabled(func() bool { return w.locked.Get() || strings.TrimSpace(name.Get()) == "" })
		})
	})
}
