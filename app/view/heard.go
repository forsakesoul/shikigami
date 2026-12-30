package view

import (
	"fmt"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// heardMark is before the ID of somebody only heard about, where another card
// has the ID of a person.
const heardMark = "heard "

func (m *Model) heardOne(id string) desk.Heard {
	return find(m.web().Heard, func(h desk.Heard) bool { return h.ID == id })
}

// hearsay are those only heard about in the circle that shows, and of them
// those that match what is looked for.
func (w *webbing) hearsay() []desk.Heard {
	c, q := w.in(), w.query.Get()
	return slices.DeleteFunc(slices.Clone(w.web().Heard), func(h desk.Heard) bool {
		return c != "" && h.Circle != c || !(matches(h.Name, q) || matches(h.Side, q) || matches(h.Does, q) || slices.ContainsFunc(h.Via, func(p desk.Passer) bool { return matches(p.Name, q) }))
	})
}

// dashed is the picture of somebody who was never talked to.
func dashed(name string, c desk.Circle, size float32) ui.Element {
	first := "?"
	for _, r := range name {
		first = string(r)
		break
	}
	ink := s.Color(gray)
	if x, ok := circleInk[c]; ok {
		ink = x.ink
	}
	e := ui.Box().Style(s.Width(size), s.Height(size), s.Radius(size/2), s.NoShrink(true), s.Align(s.Center), s.Justify(s.Center), s.BorderWidth(1.5), s.BorderStyle(s.Dashed), s.BorderColor(ink), s.Background(paper))
	e.Children(func() {
		ui.Text(first).Style(s.FontSize(size*0.42), s.FontWeight(s.Semibold), s.TextColor(ink), s.NoWrap(true))
	})
	return e
}

func passers(h desk.Heard) string {
	var out []string
	for _, p := range h.Via[:min(2, len(h.Via))] {
		out = append(out, p.Name)
	}
	return strings.Join(out, ", ")
}

// heardList is the last group of the list.
func (w *webbing) heardList() {
	t := w.T.Heard
	ui.Show(func() bool { return len(w.hearsay()) > 0 }, func() {
		ui.Column().Style(s.NoShrink(true)).Children(func() {
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Padding(6, 10, 4, 10)).Children(func() {
				ui.Text(t.Title).Style(s.FontSize(13), s.FontWeight(s.Semibold))
			})
			ui.For(w.hearsay, func(h desk.Heard) string { return h.ID }, func(h desk.Heard) {
				now := func() desk.Heard { return w.heardOne(h.ID) }
				ui.ButtonBase().Label(h.Name).OnClick(func() { w.choose(heardMark + h.ID) }).
					Style(s.Width(s.Fill), s.Justify(s.Start), s.Align(s.Center), s.Gap(10), s.Padding(7, 10, 7, 38), s.Radius(9), s.Hover(s.Background(quiet)), w.chosenGround(heardMark+h.ID)).Children(func() {
					dashed(h.Name, h.Circle, 32)
					cell := func(grow float32, text func() string, more ...s.Attr) {
						ui.Text(text).Style(append([]s.Attr{s.FontSize(13), s.Grow(grow), s.Basis(0), s.MinWidth(0), oneLine}, more...)...)
					}
					cell(1, func() string { return now().Name }, s.FontWeight(s.Semibold))
					cell(1.2, func() string { return dotted(now().Side, now().Does) })
					cell(1.2, func() string { return t.Reach(passers(now())) }, s.TextColor(s.Palette.TextMuted))
				})
			})
		})
	})
}

// hearsayRow is one thing that was passed on, always with who said so.
func (w *webbing) hearsayRow(x desk.Hearsay) {
	t := w.T.Heard
	ui.Column().Style(s.Gap(1), s.Padding(6, 0)).Children(func() {
		ui.Text(x.Text).Style(normal).Selectable()
		ui.Text(func() string { return dotted(t.By(x.By), w.ago(x.At)(), x.Where, t.Kinds[x.Kind]) }).Style(small)
		if day, err := time.Parse(time.DateOnly, x.Due); err == nil {
			ui.Text(dotted(t.Promised(w.T.Dates.Day(day)), map[bool]string{true: t.Kept}[x.Done])).Style(small)
		}
	})
}

func (w *webbing) onHeard(id, what, text, other string) {
	w.edit.Set("")
	w.note(desk.Action{Do: desk.NoteHeard, ID: id, Tag: what, Text: text, Person: other})
}

// heardPart is something to put right about them, by choosing somebody.
func (w *webbing) heardPart(h desk.Heard, what, label string, now func() string) {
	mark := heardMark + h.ID + "|" + what
	on := func() bool { return w.edit.Get() == mark }
	ui.Column().Style(s.NoShrink(true), s.Margin(0, -8), s.Radius(9), s.Background(func() s.Color {
		if on() {
			return quiet
		}
		return s.Transparent
	})).Children(func() {
		ui.ButtonBase().Label(label).Disabled(w.locked).Expanded(on).OnClick(func() {
			if w.edit.Peek() == mark {
				w.edit.Set("")
			} else {
				w.edit.Set(mark)
			}
		}).Style(s.Width(s.Fill), s.Justify(s.Start), s.Align(s.Start), s.Gap(8), s.Padding(6, 8), s.Radius(9), s.Hover(s.Background(quiet))).Children(func() {
			ui.Text(label).Style(s.FontSize(13), s.LineHeight(1.5), s.TextColor(s.Palette.TextMuted), s.Width(partWide), s.NoShrink(true))
			ui.Text(now).Style(s.FontSize(13), s.LineHeight(1.5), s.Grow(1), s.MinWidth(0))
		})
		ui.Show(on, func() {
			ui.Row().Style(s.Wrap(true), s.Gap(6), s.Padding(2, 8, 10, 8)).Children(func() {
				w.offered(label, h.Name, "", nil, func(_, key string) { w.onHeard(h.ID, what, "", key) })
			})
		})
	})
}

// heardCard is somebody the user only hears about.
func (w *webbing) heardCard(id string) {
	t := w.T.Heard
	now := func() desk.Heard { return w.heardOne(id) }
	first := ui.Untrack(now)
	ui.Row().Style(s.Gap(13), s.Align(s.Center)).Children(func() {
		dashed(first.Name, first.Circle, 52)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(3)).Children(func() {
			ui.Text(func() string { return now().Name }).Style(s.FontSize(18), s.FontWeight(s.Semibold), s.LineHeight(1.3), oneLine).Selectable()
			ui.Row().Style(s.Gap(6), s.Wrap(true), s.Align(s.Center)).Children(func() {
				pill(w.circleName(first.Circle), circleInk[first.Circle])
				pill(t.Only, toneQuiet)
			})
		})
		iconButton(icons.X, w.T.Net.Close, func() { w.choose("") })
	})
	ui.Text(t.OnlySub).Style(small, s.Margin(10, 0, 0, 0))
	if of := dotted(first.Side, first.Does); of != "" {
		ui.Text(of).Style(s.FontSize(13), s.LineHeight(1.5), s.Margin(6, 0, 0, 0))
	}
	ui.Column().Style(s.Margin(12, 0, 0, 0)).Children(func() {
		w.heardPart(first, "via", t.Via, func() string { return passers(now()) })
		w.heardPart(first, "is", t.IsKnown, func() string { return "" })
	})
	// To whoever passes it on.
	ui.Row().Style(s.Gap(6), s.Wrap(true), s.Margin(6, 0, 0, 0)).Children(func() {
		ui.For(func() []desk.Passer {
			return slices.DeleteFunc(slices.Clone(now().Via), func(p desk.Passer) bool { return w.owner(p.Key).ID == "" })
		}, func(p desk.Passer) string { return p.Key }, func(p desk.Passer) {
			option(t.Reach(p.Name), t.Reach(p.Name), false, func() { w.choose(ui.Untrack(func() string { return w.owner(p.Key).ID })) })
		})
	})
	head(t.Told)
	ui.For(func() []desk.Hearsay { return now().Words }, func(x desk.Hearsay) string { return fmt.Sprint(x) }, w.hearsayRow)
	ui.Row().Style(s.Margin(18, 0, 0, 0)).Children(func() {
		button(t.Drop, icons.Trash2, danger, func() { w.onHeard(id, "drop", "", "") }).Disabled(w.locked)
	})
}

// passedOn is on the card of somebody who speaks of people one only hears about.
func (w *webbing) passedOn(now func() desk.Known) {
	from := func() []desk.Heard {
		return slices.DeleteFunc(slices.Clone(w.web().Heard), func(h desk.Heard) bool {
			return !slices.ContainsFunc(h.Via, func(p desk.Passer) bool { return p.Key != "" && now().Side(p.Key).Key != "" })
		})
	}
	ui.Show(func() bool { return len(from()) > 0 }, func() {
		head(w.T.Heard.Through(ui.Untrack(now).Name))
		ui.Row().Style(s.Gap(6), s.Wrap(true), s.Padding(4, 0)).Children(func() {
			ui.For(from, func(h desk.Heard) string { return h.ID + h.Name + h.Side }, func(h desk.Heard) {
				option(dotted(h.Name, h.Side), h.Name, false, func() { w.choose(heardMark + h.ID) })
			})
		})
	})
}

// heardFrom is where they are noted from, app by app.
func (w *webbing) heardFrom() {
	t, m := w.T.Heard, w.Model
	apps := func() (out []string) {
		if !m.noLark() {
			out = append(out, "lark")
		}
		for _, a := range m.learnApps() {
			out = append(out, string(a))
		}
		return append(out, "mail")
	}
	section(t.From, func() {
		ui.Row().Style(row).Children(func() { ui.Text(t.FromSub).Style(small, s.Grow(1), s.MinWidth(0)) })
		ui.For(apps, func(a string) string { return a }, func(a string) {
			label, sub := t.In(w.T.Net.Apps[a]), t.DatesSub
			switch a {
			case "lark":
				sub = t.LarkSub
			case "wechat":
				sub = t.WeChat
			}
			ui.Column().Children(func() {
				line()
				setting(label, sub, func() {
					m.toggle(label, func() bool { return !slices.Contains(m.web().Quiet, a) }, func(on bool) {
						to := "off"
						if on {
							to = "on"
						}
						w.onHeard(a, "quiet", to, "")
					})
				})
			})
		})
	})
}
