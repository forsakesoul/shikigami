package view

import (
	"cmp"
	"fmt"
	"slices"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const (
	lane   = 46 // the height of a place in the graph of sessions
	block  = 38 // and of what stands on it
	laneW  = 29 // the width of a column, in percent
	middle = 35.5
	right  = 71
)

// wire is a line between two places: from a session to a chat, or from a chat
// to a person.
type wire struct {
	x0, x1  float32
	y0, y1  int
	session string
}

// loom is where everything stands: sessions by project, their chats beside
// them, and the people of those chats.
type loom struct {
	projects map[string]int // the line of each heading
	workers  map[string]int
	chats    map[string]int
	people   map[string]int
	wires    []wire
	rows     int
	idle     int
}

func weave(web desk.Web) (l loom) {
	l.projects, l.workers, l.chats, l.people = map[string]int{}, map[string]int{}, map[string]int{}, map[string]int{}
	has := func(id string) bool {
		return slices.ContainsFunc(web.Matters, func(m desk.Matter) bool { return m.Session == id })
	}
	var list []desk.Worker
	for _, x := range web.Sessions {
		if has(x.ID) {
			list = append(list, x)
		} else if x.Open {
			l.idle++
		}
	}
	slices.SortStableFunc(list, func(a, b desk.Worker) int {
		return cmp.Or(cmp.Compare(a.Project, b.Project), cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID))
	})
	row, chat, who := 0, 0, 0
	for _, x := range list {
		if _, ok := l.projects[x.Project]; !ok && x.Project != "" {
			row = max(row, chat)
			l.projects[x.Project] = row
			row++
		}
		l.workers[x.ID] = row
		chat = max(chat, row)
		row++
		for _, m := range web.Matters {
			if m.Session != x.ID {
				continue
			}
			if _, ok := l.chats[m.Chat]; !ok {
				l.chats[m.Chat] = chat
				chat++
			}
			l.wires = append(l.wires, wire{laneW, middle, l.workers[x.ID], l.chats[m.Chat], x.ID})
			if m.Who == "" {
				continue
			}
			if _, ok := l.people[m.Who]; !ok {
				who = max(who, l.chats[m.Chat])
				l.people[m.Who] = who
				who++
			}
			l.wires = append(l.wires, wire{middle + laneW, right, l.chats[m.Chat], l.people[m.Who], x.ID})
		}
	}
	l.rows = max(row, chat, who)
	return l
}

func (w *webbing) sessions() {
	t := w.T.Net
	of := func() desk.Web { return w.web().Web }
	ui.DynamicOn(func() string { x := of(); return fmt.Sprint(x.Sessions, x.Pass) + matterKey(x.Matters) }, func(string) {
		web := ui.Untrack(of)
		l := weave(web)
		if len(l.workers) == 0 {
			nothing(icons.SquareTerminal, t.NoWeb, t.NoWebSub, nil)
			return
		}
		// The session whose lines alone show; a new graph starts with all.
		focus := ui.NewSignal("")
		near := func(id string, is func(m desk.Matter) string) bool {
			f := focus.Get()
			return f == "" || slices.ContainsFunc(web.Matters, func(m desk.Matter) bool { return m.Session == f && is(m) == id })
		}
		dim := func(on func() bool) s.Attr {
			return s.Opacity(func() float32 {
				if on() {
					return 1
				}
				return 0.3
			})
		}
		at := func(x float32, row int) s.Attr {
			return s.Of(s.Position(s.Absolute), s.Left(s.Percent(x)), s.Top(float32(row*lane)), s.Width(s.Percent(laneW)), s.Height(block), s.Radius(8), s.Padding(0, 10), s.Gap(8), s.Align(s.Center), s.Justify(s.Start))
		}
		two := func(name, sub string) {
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(name).Style(s.FontSize(12.5), s.FontWeight(s.Medium), s.LineHeight(1.35), oneLine)
				if sub != "" {
					ui.Text(sub).Style(s.FontSize(11), s.LineHeight(1.3), s.TextColor(s.Palette.TextMuted), oneLine)
				}
			})
		}
		ui.Box().Style(card, s.Padding(14), s.NoShrink(true)).Children(func() {
			ui.Box().Style(s.Position(s.Relative), s.Width(s.Fill), s.Height(float32(l.rows*lane)), s.NoShrink(true)).Children(func() {
				lines := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill))
				lines.Draw(func(p *ui.Painter, r ui.Rect) {
					f := focus.Peek()
					for _, bright := range []bool{false, true} {
						for _, x := range l.wires {
							if on := f == "" || x.session == f; on != bright {
								continue
							}
							ink := s.Color(hairline)
							if bright {
								ink = accent
							}
							x0, x1 := r.X+r.W*x.x0/100, r.X+r.W*x.x1/100
							y0, y1 := r.Y+float32(x.y0*lane)+block/2, r.Y+float32(x.y1*lane)+block/2
							half := (x1 - x0) / 2
							p.StrokePath((&ui.Path{}).MoveTo(x0, y0).CubeTo(x0+half, y0, x1-half, y1, x1, y1), 1.25, ink)
						}
					}
				})
				ui.Watch(focus.Get, func(string, string) { lines.Repaint() })
				for name, row := range l.projects {
					ui.Box().Style(at(0, row), s.Align(s.Start), s.Justify(s.End), s.Padding(0, 4, 4, 4)).Children(func() { caption(name).Style(oneLine) })
				}
				for _, x := range web.Sessions {
					row, ok := l.workers[x.ID]
					if !ok {
						continue
					}
					sub := w.T.Sessions[desk.Idle]
					if !x.Open {
						sub = t.Closed
					} else if x.Busy {
						sub = w.T.Sessions[desk.Working]
					}
					for _, p := range web.Pass {
						if p.To == x.ID {
							sub = dotted(sub, "← "+find(web.Sessions, func(y desk.Worker) bool { return y.ID == p.From }).Name)
						}
					}
					ui.ButtonBase().Label(x.Name).Tooltip(dotted(x.Name, sub)).OnClick(func() {
						if focus.Peek() == x.ID {
							focus.Set("")
						} else {
							focus.Set(x.ID)
						}
					}).Style(at(0, row), s.Background(accentTint), s.Hover(s.Background(chosenRow)), dim(func() bool { return focus.Get() == "" || focus.Get() == x.ID })).Children(func() { two(x.Name, sub) })
				}
				for _, m := range web.Matters {
					row, ok := l.chats[m.Chat]
					// A chat that two sessions are at stands there once.
					if !ok || find(web.Matters, func(y desk.Matter) bool { return y.Chat == m.Chat }) != m {
						continue
					}
					name := cmp.Or(m.Name, t.Someone)
					if m.Group {
						name = cmp.Or(m.Name, t.SomeGroup)
					}
					ui.ButtonBase().Label(name).Tooltip(dotted(name, t.Kinds[m.Kind])).
						Style(at(middle, row), s.Background(cardColor), s.BorderWidth(1), s.BorderColor(s.Palette.BorderStrong), s.Hover(s.Background(s.Palette.SurfaceHover)), dim(func() bool { return near(m.Chat, func(y desk.Matter) string { return y.Chat }) })).
						Menu(func(menu *ui.Menu) {
							for _, x := range web.Sessions {
								if x.Open && x.ID != m.Session {
									menu.Item(t.HandTo(dotted(x.Name, x.Project))).Disabled(w.locked.Peek()).OnClick(func() { w.Do(desk.Action{Do: desk.HandOver, ID: m.Chat, App: desk.Lark, Name: name, Person: x.ID}) })
								}
							}
							menu.Separator()
							menu.Item(w.T.OpenChat[desk.Lark]).OnClick(func() { w.Do(desk.Action{Do: desk.OpenChat, ID: m.Chat, App: desk.Lark, Name: name}) })
						}).Children(func() { two(name, t.Kinds[m.Kind]) })
				}
				for key, row := range l.people {
					k := find(ui.Untrack(w.web).People, func(k desk.Known) bool { return k.Side(key).Key != "" })
					name := cmp.Or(k.Name, find(web.Matters, func(m desk.Matter) bool { return m.Who == key }).Name, t.Someone)
					ui.ButtonBase().Label(name+" "+t.Work).OnClick(func() {
						if k.ID != "" {
							w.choose(k.ID)
						}
					}).Style(at(right, row), s.Hover(s.Background(quiet)), dim(func() bool { return near(key, func(m desk.Matter) string { return m.Who }) })).Children(func() {
						face(name, false, 26)
						ui.Text(name).Style(s.FontSize(12.5), s.Grow(1), s.MinWidth(0), oneLine)
					})
				}
			})
		})
		more := ""
		if l.idle > 0 {
			more = t.Idle(l.idle)
		}
		ui.Text(t.WebLegend+w.T.Space+more).Style(small, s.Padding(0, 4))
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
