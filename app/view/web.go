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

// workers are the sessions with a chat in hand, by project.
func workers(web desk.Web) (out []desk.Worker, idle int) {
	for _, x := range web.Sessions {
		if slices.ContainsFunc(web.Matters, func(m desk.Matter) bool { return m.Session == x.ID }) {
			out = append(out, x)
		} else if x.Open {
			idle++
		}
	}
	slices.SortStableFunc(out, func(a, b desk.Worker) int {
		return cmp.Or(cmp.Compare(a.Project, b.Project), cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID))
	})
	return out, idle
}

// busiest is the session that the graph of sessions starts with.
func (m *Model) busiest() (id string) {
	web, most := m.web().Web, 0
	list, _ := workers(web)
	for _, x := range list {
		n := 0
		for _, y := range web.Matters {
			if y.Session == x.ID {
				n++
			}
		}
		if n > most {
			id, most = x.ID, n
		}
	}
	return id
}

func (w *webbing) standing(x desk.Worker) (string, tone) {
	switch {
	case !x.Open:
		return w.T.Net.Closed, toneQuiet
	case x.Busy:
		return w.T.Sessions[desk.Working], circleInk[desk.Work]
	}
	return w.T.Sessions[desk.Idle], toneQuiet
}

// workerNow is a session as it is now.
func (w *webbing) workerNow(id string) desk.Worker {
	return find(w.web().Web.Sessions, func(x desk.Worker) bool { return x.ID == id })
}

// doing is what a session does now, with the time where that is old.
func (w *webbing) doing(x desk.Worker) string {
	if x.Doing == "" || x.Since.IsZero() {
		return x.Doing
	}
	return dotted(w.ago(x.Since)(), x.Doing)
}

// aboutWorker is all there is to say of a session, a few lines.
func (w *webbing) aboutWorker(x desk.Worker) string {
	const long = 240
	doing := w.doing(x)
	if r := []rune(doing); len(r) > long {
		doing = string(r[:long]) + "…"
	}
	last := ""
	if !x.Last.IsZero() {
		last = w.T.Net.LastSaid(w.ago(x.Last)())
	}
	state, _ := w.standing(x)
	lines := []string{x.Name, dotted(x.Project, state), doing, dotted(last, x.Code)}
	return strings.Join(slices.DeleteFunc(lines, func(l string) bool { return l == "" }), "\n")
}

// workersKey changes when the graph of sessions is to be drawn anew. What they
// do changes all the time and only its text does then.
func workersKey(list []desk.Worker) string {
	out := ""
	for _, x := range list {
		out += fmt.Sprint(x.ID, x.Name, x.Project, x.Open, x.Busy, x.CanOpen, ";")
	}
	return out
}

func (w *webbing) matterName(m desk.Matter) string {
	if m.Group {
		return cmp.Or(m.Name, w.T.Net.SomeGroup)
	}
	return cmp.Or(m.Name, w.T.Net.Someone)
}

// goneWord says that somebody left the company, and nothing for the others.
func (w *webbing) goneWord(key string) string {
	if w.gone(key) {
		return w.T.Net.Left
	}
	return ""
}

// party is the picture of whoever a chat in the graph is with.
func (w *webbing) party(m desk.Matter, size float32) ui.Element {
	chat := ""
	if m.Group {
		chat = m.Chat
	}
	return w.addressee(m.Who, chat, w.matterName(m), size)
}

const (
	workHigh, workStep     = 54, 64
	matterHigh, matterStep = 54, 72
	personR, personStep    = 23, 92
)

// loom is where everything in the graph of sessions stands: from the top, in
// points, by ID.
type loom struct {
	projects, workers, chats, people map[string]float32
	high                             float32
}

// weave lays out all sessions, and only the chats and people that belong to
// what is chosen, in the middle of the height.
func weave(list []desk.Worker, matters []desk.Matter, high float32) (l loom) {
	l.projects, l.workers, l.chats, l.people = map[string]float32{}, map[string]float32{}, map[string]float32{}, map[string]float32{}
	y := float32(18)
	project := "\x00"
	for _, x := range list {
		if x.Project != project {
			if project != "\x00" {
				y += 8
			}
			project = x.Project
			l.projects[project] = y
			y += 24
		}
		l.workers[x.ID] = y
		y += workStep
	}
	var chats, people []string
	for _, m := range matters {
		if !slices.Contains(chats, m.Chat) {
			chats = append(chats, m.Chat)
		}
		if m.Who != "" && !slices.Contains(people, m.Who) {
			people = append(people, m.Who)
		}
	}
	l.high = max(y, high, float32(len(chats))*matterStep+36, float32(len(people))*personStep+36)
	spread := func(ids []string, step, own float32, at map[string]float32) {
		for i, id := range ids {
			at[id] = l.high/2 + (float32(i)-float32(len(ids)-1)/2)*step - own/2
		}
	}
	spread(chats, matterStep, matterHigh, l.chats)
	spread(people, personStep, personR*2, l.people)
	return l
}

// belong are the chats of the session chosen, or of the person.
func (w *webbing) belong() []desk.Matter {
	web, session := w.web(), w.worker.Get()
	k := w.person(w.chosen.Get())
	return slices.DeleteFunc(slices.Clone(web.Web.Matters), func(m desk.Matter) bool {
		if session != "" {
			return m.Session != session
		}
		return m.Who == "" || k.Side(m.Who).Key == ""
	})
}

func (w *webbing) pick(session string) {
	w.edit.Set("")
	w.worker.Set(session)
}

func (w *webbing) sessions() {
	t := w.T.Net
	of := func() desk.Web { return w.web().Web }
	ui.DynamicOn(func() string { x := of(); return workersKey(x.Sessions) + fmt.Sprint(x.Pass) + matterKey(x.Matters) }, func(string) {
		web := ui.Untrack(of)
		list, idle := workers(web)
		if len(list) == 0 {
			nothing(icons.SquareTerminal, t.NoWeb, t.NoWebSub, nil)
			return
		}
		area := ui.Column().Style(s.Grow(1), s.MinHeight(0))
		size := area.Size()
		area.Children(func() {
			ui.Row().Style(s.Gap(10), s.Padding(0, 20, 8, 20), s.Align(s.Center), s.NoShrink(true)).Children(func() {
				more := ""
				if idle > 0 {
					more = w.T.Space + t.Idle(idle)
				}
				ui.Text(t.PickOne+more).Style(small, s.Grow(1), s.MinWidth(0))
				ui.Segmented(w.rows, t.AsMap, t.AsList).Label(t.Sessions)
			})
			ui.DynamicOn(w.rows.Get, func(rows int) {
				if rows == 1 {
					w.scroll(func() { w.sessionRows(web, list, func() bool { return size.Get().Width >= 760 }) })
				} else {
					w.sessionMap(web, list)
				}
			})
		})
	})
}

// sessionRows lists the sessions. Where there is no room, wide is false and the
// names of their chats are left to the pictures.
func (w *webbing) sessionRows(web desk.Web, list []desk.Worker, wide func() bool) {
	project := "\x00"
	const few = 4 // pictures in a row
	for _, x := range list {
		if x.Project != project {
			project = x.Project
			ui.Text(cmp.Or(project, w.T.Net.NoFree)).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.Margin(8, 10, -8, 10))
		}
		var names []string
		var with []desk.Matter
		n := 0
		for _, m := range web.Matters {
			if m.Session == x.ID {
				if name := w.matterName(m); !slices.Contains(names, name) {
					names, with = append(names, name), append(with, m)
				}
				n++
			}
		}
		ui.ButtonBase().Label(x.Name).Tooltip(func() string { return w.aboutWorker(w.workerNow(x.ID)) }).OnClick(func() { w.pick(x.ID) }).Style(s.Gap(12), s.Padding(9, 10), s.Radius(9), s.Align(s.Center), s.Justify(s.Start), s.NoShrink(true), s.Hover(s.Background(quiet)), s.Background(func() s.Color {
			if w.worker.Get() == x.ID {
				return chosenRow
			}
			return s.Transparent
		})).Children(func() {
			ui.Text(x.Name).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.Grow(1), s.Basis(0), s.MinWidth(0), oneLine)
			ui.Text(func() string { return w.doing(w.workerNow(x.ID)) }).Style(s.FontSize(13), s.TextColor(s.Palette.TextMuted), s.Grow(1.8), s.Basis(0), s.MinWidth(0), oneLine)
			ui.Row().Style(s.MinWidth(64), s.NoShrink(true)).Children(func() { pill(w.standing(x)) })
			ui.Text(itoa(n)).Style(small, digits)
			ui.Row().Style(s.Gap(4), s.Width(few*24), s.NoShrink(true)).Children(func() {
				for _, m := range with[:min(len(with), few)] {
					w.party(m, 20)
				}
			})
			ui.Show(wide, func() {
				ui.Text(dotted(names...)).Style(s.FontSize(13), s.TextColor(s.Palette.TextMuted), s.Grow(1), s.Basis(0), s.MinWidth(0), oneLine)
			})
		})
	}
}

func (w *webbing) sessionMap(web desk.Web, list []desk.Worker) {
	view := ui.ScrollView().Style(s.Grow(1), s.MinHeight(0))
	size := view.Size()
	view.Children(func() {
		ui.DynamicOn(func() string {
			z := size.Get()
			if z.Width < 1 {
				return ""
			}
			return fmt.Sprint(int(z.Width)/4*4, " ", int(z.Height)/4*4, " ", w.worker.Get(), matterKey(w.belong()))
		}, func(key string) {
			if key == "" {
				return
			}
			z := ui.Untrack(size.Get)
			matters := ui.Untrack(w.belong)
			w.woven(web, list, matters, weave(list, matters, z.Height-2), z.Width)
		})
	})
}

func (w *webbing) woven(web desk.Web, list []desk.Worker, matters []desk.Matter, l loom, wide float32) {
	t := w.T.Net
	const left = 20
	first := min(max(wide*.34, 140), 320)
	middle, second := wide*.4, min(max(wide*.29, 130), 240)
	right := wide - 64
	if middle < left+first+26 {
		middle = left + first + 26
	}
	at := func(x, y, w, h float32) s.Attr {
		return s.Of(s.Position(s.Absolute), s.Left(x), s.Top(y), s.Width(w), s.Height(h), s.Radius(10), s.Align(s.Center), s.Justify(s.Start))
	}
	session := ui.Untrack(w.worker.Get)
	ui.Box().Style(s.Position(s.Relative), s.Width(s.Fill), s.Height(l.high), s.NoShrink(true)).Children(func() {
		ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill)).Draw(func(p *ui.Painter, r ui.Rect) {
			curve := func(x0, y0, x1, y1 float32) {
				half := (x1 - x0) / 2
				p.StrokePath((&ui.Path{}).MoveTo(r.X+x0, r.Y+y0).CubeTo(r.X+x0+half, r.Y+y0, r.X+x1-half, r.Y+y1, r.X+x1, r.Y+y1), 2.5, accent)
			}
			for _, m := range matters {
				y := l.chats[m.Chat] + matterHigh/2
				if from, ok := l.workers[m.Session]; ok {
					curve(left+first, from+workHigh/2, middle, y)
				}
				if m.Who != "" {
					curve(middle+second, y, right-personR, l.people[m.Who]+personR)
				}
			}
		})
		for name, y := range l.projects {
			ui.Text(name).Style(s.Position(s.Absolute), s.Left(left), s.Top(y), s.Width(first), small, oneLine)
		}
		for _, x := range list {
			on := x.ID == session || slices.ContainsFunc(matters, func(m desk.Matter) bool { return m.Session == x.ID })
			ground, edge, thick := pane, s.Color(orbitInk), float32(1)
			if on {
				ground = circleInk[desk.Work].tint
			}
			if x.ID == session {
				edge, thick = accent, 2
			}
			text, ink := w.standing(x)
			ui.ButtonBase().Label(x.Name).Tooltip(func() string { return w.aboutWorker(w.workerNow(x.ID)) }).OnClick(func() { w.pick(x.ID) }).
				Style(at(left, l.workers[x.ID], first, workHigh), s.Background(ground), s.BorderWidth(thick), s.BorderColor(edge), s.Padding(0, 10), s.Gap(8)).Children(func() {
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
						ui.Text(x.Name).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.LineHeight(1.4), s.Grow(1), s.MinWidth(0), oneLine)
						ui.Text(text).Style(s.FontSize(12), s.FontWeight(s.Semibold), s.TextColor(ink.ink), s.NoWrap(true), s.NoShrink(true))
					})
					doing := func() string { return w.doing(w.workerNow(x.ID)) }
					ui.Show(func() bool { return doing() != "" }, func() {
						ui.Text(doing).Style(s.FontSize(11.5), s.LineHeight(1.4), s.TextColor(s.Palette.TextMuted), oneLine)
					})
				})
			})
		}
		drawn := map[string]bool{}
		for _, m := range matters {
			if drawn[m.Chat] {
				continue
			}
			drawn[m.Chat] = true
			name, mark := w.matterName(m), "matter|"+m.Chat
			ui.ButtonBase().Label(name+" "+t.Kinds[m.Kind]).Tooltip(dotted(name, t.Kinds[m.Kind])).OnClick(func() {
				if w.edit.Peek() == mark {
					w.edit.Set("")
				} else {
					w.edit.Set(mark)
				}
			}).Style(at(middle, l.chats[m.Chat], second, matterHigh), s.Background(paper), s.BorderWidth(1.5), s.BorderColor(func() s.Color {
				if w.edit.Get() == mark {
					return accent
				}
				return orbitInk
			}), s.Padding(0, 10), s.Gap(9), s.Hover(s.Background(pane))).Children(func() {
				w.party(m, 28)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(name).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.LineHeight(1.4), oneLine)
					ui.Text(func() string { return dotted(t.Kinds[m.Kind], w.goneWord(m.Who)) }).Style(s.FontSize(11.5), s.LineHeight(1.4), s.TextColor(s.Palette.TextMuted), oneLine)
				})
			})
		}
		for key, y := range l.people {
			k := ui.Untrack(func() desk.Known { return w.owner(key) })
			name := cmp.Or(k.Name, find(web.Matters, func(m desk.Matter) bool { return m.Who == key }).Name, t.Someone)
			ui.ButtonBase().Label(name+" "+t.Work).OnClick(func() {
				if k.ID != "" {
					w.edit.Set("")
					w.chosen.Set(k.ID)
					w.worker.Set("")
				}
			}).Style(s.Position(s.Absolute), s.Left(right-44), s.Top(y-3), s.Width(88), s.Direction(s.Vertical), s.Align(s.Center), s.Gap(2)).Children(func() {
				ui.Box().Style(s.Radius(personR+3), s.Padding(3), s.Background(func() s.Color {
					if k.ID != "" && w.chosen.Get() == k.ID && w.worker.Get() == "" {
						return accent
					}
					return paper
				})).Children(func() { w.portrait(key, name, false, personR*2) })
				ui.Text(name).Style(s.FontSize(12.5), s.FontWeight(s.Semibold), s.LineHeight(1.3), s.MaxWidth(s.Fill), oneLine)
				ui.Show(func() bool { return w.gone(key) }, func() {
					ui.Text(t.Left).Style(s.FontSize(11), s.LineHeight(1.25), s.TextColor(goneTone.ink), s.NoWrap(true))
				})
			})
		}
		if len(matters) == 0 {
			ui.Text(t.NoMatter).Style(s.Position(s.Absolute), s.Left(middle), s.Top(l.high/2-10), normal, s.TextColor(s.Palette.TextMuted))
		}
	})
}

// workerCard is the card of a session: what it has in hand and with whom.
func (w *webbing) workerCard(id string, shut bool) {
	t := w.T.Net
	of := func() desk.Worker { return find(w.web().Web.Sessions, func(x desk.Worker) bool { return x.ID == id }) }
	ui.DynamicOn(of, func(x desk.Worker) {
		ui.Row().Style(s.Align(s.Center)).Children(func() {
			ui.Text(x.Name).Style(s.FontSize(18), s.FontWeight(s.Semibold), s.LineHeight(1.3), s.Grow(1), s.MinWidth(0)).Selectable()
			if shut {
				iconButton(icons.X, t.Close, func() { w.edit.Set("") })
			}
		})
		ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Margin(6, 0, 0, 0)).Children(func() {
			pill(w.standing(x))
			if x.Project != "" {
				ui.Text(t.Project(x.Project)).Style(small, oneLine)
			}
		})
		if x.Doing != "" {
			ui.Text(func() string { return w.doing(x) }).Style(normal, s.Margin(12, 0, 0, 0)).Selectable()
		}
		ui.Text(func() string {
			if x.Last.IsZero() {
				return ""
			}
			return t.LastSaid(w.ago(x.Last)())
		}).Style(small, s.Margin(6, 0, 0, 0))
		web := ui.Untrack(w.web).Web
		name := func(id string) string {
			return find(web.Sessions, func(y desk.Worker) bool { return y.ID == id }).Name
		}
		for _, p := range web.Pass {
			text := ""
			if p.To == id && name(p.From) != "" {
				text = t.SentBy(name(p.From))
			} else if p.From == id && name(p.To) != "" {
				text = t.Sent(name(p.To))
			}
			if text != "" {
				ui.Box().Style(s.Margin(12, 0, 0, 0), s.Padding(9, 12), s.Radius(10), s.Background(quiet)).Children(func() { ui.Text(text).Style(normal) })
			}
		}
	})
	w.hands(func(m desk.Matter) bool { return m.Session == id }, func(m desk.Matter) string { return t.Kinds[m.Kind] })
	type partner struct{ key, name string }
	with := func() (out []partner) {
		for _, m := range w.web().Web.Matters {
			if k := w.owner(m.Who); m.Session == id && k.ID != "" && !slices.Contains(out, partner{k.ID, k.Name}) {
				out = append(out, partner{k.ID, k.Name})
			}
		}
		return out
	}
	ui.Show(func() bool { return len(with()) > 0 }, func() {
		head(t.TalksTo)
		ui.For(with, func(x partner) partner { return x }, func(x partner) {
			ui.ButtonBase().Label(x.name+" "+t.TalksTo).OnClick(func() { w.chosen.Set(x.key); w.worker.Set("") }).
				Style(s.Margin(0, -8), s.Padding(6, 8), s.Gap(10), s.Radius(9), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(quiet))).Children(func() {
				w.portrait(x.key, x.name, false, 28)
				ui.Text(x.name).Style(strong, s.NoWrap(true))
				ui.Text(func() string { return w.role(w.person(x.key), desk.Work) }).Style(small, s.Grow(1), s.MinWidth(0), oneLine)
			})
		})
	})
}

// hands lists chats that sessions look after. A click offers the other
// sessions to hand one to.
func (w *webbing) hands(mine func(desk.Matter) bool, about func(desk.Matter) string) {
	t := w.T.Net
	of := func() []desk.Matter {
		return slices.DeleteFunc(slices.Clone(w.web().Web.Matters), func(m desk.Matter) bool { return !mine(m) })
	}
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		head(t.Matters)
		ui.For(of, func(m desk.Matter) string { return fmt.Sprint(m.Chat, m.Session, m.Name, m.Kind) }, func(m desk.Matter) {
			name, mark := w.matterName(m), "matter|"+m.Chat
			open := func() bool { return w.edit.Get() == mark }
			ui.Column().Style(s.Margin(0, -8), s.Radius(9), s.NoShrink(true), s.Background(func() s.Color {
				if open() {
					return quiet
				}
				return s.Transparent
			})).Children(func() {
				ui.ButtonBase().Label(name+" "+t.Matters).Expanded(open).OnClick(func() {
					if w.edit.Peek() == mark {
						w.edit.Set("")
					} else {
						w.edit.Set(mark)
					}
				}).Style(s.Align(s.Center), s.Justify(s.Start), s.Gap(10), s.Padding(6, 8), s.Radius(9), s.Hover(s.Background(quiet))).Children(func() {
					w.party(m, 28)
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Text(name).Style(strong, oneLine)
						ui.Text(func() string { return about(m) }).Style(small, oneLine)
					})
				})
				ui.Show(open, func() {
					ui.Row().Style(s.Wrap(true), s.Gap(6), s.Padding(2, 8, 10, 8)).Children(func() {
						for _, x := range ui.Untrack(w.web).Web.Sessions {
							if x.Open && x.ID != m.Session {
								label := t.HandTo(dotted(x.Name, x.Project))
								option(t.HandTo(x.Name), label, false, func() {
									w.Do(desk.Action{Do: desk.HandOver, ID: m.Chat, App: desk.Lark, Name: name, Person: x.ID})
								}).Disabled(w.locked)
							}
						}
						option(w.T.OpenChat[desk.Lark], w.T.OpenChat[desk.Lark], false, func() { w.Do(desk.Action{Do: desk.OpenChat, ID: m.Chat, App: desk.Lark, Name: name}) })
					})
				})
			})
		})
	})
}

// matterKey changes when the graph does, and not with every message.
func matterKey(list []desk.Matter) string {
	out := ""
	for _, m := range list {
		out += fmt.Sprint(m.Chat, m.Name, m.Session, m.Kind, m.Who, ";")
	}
	return out
}
