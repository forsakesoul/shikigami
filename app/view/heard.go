package view

import (
	"cmp"
	"context"
	"fmt"
	"math"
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
		return h.Is != "" || c != "" && h.Circle != c || !(matches(h.Name, q) || matches(h.Side, q) || matches(h.Does, q) || slices.ContainsFunc(h.Via, func(p desk.Passer) bool { return matches(p.Name, q) }))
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
		group := ui.Column().Style(s.NoShrink(true))
		if w.toHeard {
			w.toHeard = false
			w.post(func() { group.ScrollIntoView(ui.ScrollIntoViewOptions{Align: s.Start}) })
		}
		group.Children(func() {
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
func (w *webbing) hearsayRow(of string, x desk.Hearsay) {
	t := w.T.Heard
	ui.Row().Style(s.Gap(8), s.Align(s.Start), s.Padding(6, 0)).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(x.Text).Style(normal).Selectable()
			ui.Text(func() string { return dotted(t.By(x.By), w.ago(x.At)(), x.Where, t.Kinds[x.Kind]) }).Style(small)
			if day, err := time.Parse(time.DateOnly, x.Due); err == nil {
				e := ui.Text(t.Promised(w.T.Dates.Day(day))).Style(small)
				if x.Done {
					ui.Text(t.Kept).Style(small)
				} else {
					e.Style(s.TextColor(amber))
				}
			}
		})
		if x.Kind == "promised" {
			label, do := t.Kept, "done"
			if x.Done {
				label, do = t.NotKept, "open"
			}
			button(label, nil, bare, func() { w.onHeard(of, do, x.ID, "") }).Label(label + " " + x.Text).Disabled(w.locked)
		}
	})
}

func (w *webbing) onHeard(id, what, text, other string) {
	w.edit.Set("")
	w.note(desk.Action{Do: desk.NoteHeard, ID: id, Tag: what, Text: text, Person: other})
}

// heardPart is one thing about them, which a click changes.
func (w *webbing) heardPart(id, what, label string, now func() string, open func()) {
	mark := heardMark + id + "|" + what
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
			ui.Text(func() string { return cmp.Or(now(), w.T.Net.Unknown) }).Style(s.FontSize(13), s.LineHeight(1.5), s.Grow(1), s.MinWidth(0))
		})
		ui.Show(on, func() {
			ui.Row().Style(s.Wrap(true), s.Gap(6), s.Padding(2, 8, 10, 8)).Children(func() {
				if open != nil {
					open()
					return
				}
				v := ui.NewSignal(ui.Untrack(now))
				save := func() { w.onHeard(id, what, strings.TrimSpace(v.Peek()), "") }
				ui.TextInput(v).OnSubmit(save).Label(label+" "+w.T.Memory.Save).Style(s.Grow(1), s.MinWidth(0), s.Height(28), s.FontSize(12.5))
				button(w.T.Memory.Save, nil, plain, save).Disabled(func() bool { return what == "name" && strings.TrimSpace(v.Get()) == "" })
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
	pick := func(what, chosen string, likely []desk.Likely) func() {
		return func() {
			w.offered(map[string]string{"via": t.Via, "is": t.IsKnown}[what], first.ID, chosen, likely, func(_, key string) { w.onHeard(id, what, "", key) })
		}
	}
	ui.Column().Style(s.Margin(12, 0, 0, 0)).Children(func() {
		w.heardPart(id, "via", t.Via, func() string { return passers(now()) }, pick("via", "", nil))
		w.heardPart(id, "name", t.Name, func() string { return now().Name }, nil)
		w.heardPart(id, "side", t.Side, func() string { return now().Side }, nil)
		w.heardPart(id, "does", t.Does, func() string { return now().Does }, nil)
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
	ui.For(func() []desk.Hearsay { return now().Words }, func(x desk.Hearsay) string { return fmt.Sprint(x) }, func(x desk.Hearsay) { w.hearsayRow(id, x) })
	w.aboutThem(first.Name)
	ui.Column().Style(s.Margin(18, 0, 0, 0)).Children(func() {
		w.heardPart(id, "is", t.IsKnown, func() string { return "" }, pick("is", "", nil))
		others := func() []desk.Heard {
			return slices.DeleteFunc(slices.Clone(w.web().Heard), func(h desk.Heard) bool { return h.ID == id || h.Is != "" || h.Circle != now().Circle })
		}
		ui.Show(func() bool { return len(others()) > 0 }, func() {
			w.heardPart(id, "same", t.Same, func() string { return "" }, func() {
				for _, h := range ui.Untrack(others) {
					option(dotted(h.Name, h.Side), t.Same+" "+h.Name, false, func() { w.onHeard(id, "same", "", h.ID) })
				}
			})
		})
	})
	ui.Row().Style(s.Gap(8), s.Wrap(true), s.Margin(10, 0, 0, 0)).Children(func() {
		ui.Show(func() bool { return now().Joined }, func() {
			button(t.Apart, nil, plain, func() { w.onHeard(id, "apart", "", "") }).Disabled(w.locked)
		})
		button(t.Drop, icons.Trash2, danger, func() { w.onHeard(id, "drop", "", "") }).Disabled(w.locked)
	})
}

// aboutThem are the matters in which the name comes up.
func (w *webbing) aboutThem(name string) {
	if !ui.Untrack(w.remembers) {
		return
	}
	got := ui.NewSignalFunc([]desk.Hit(nil), func(a, b []desk.Hit) bool { return fmt.Sprint(a) == fmt.Sprint(b) })
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	r := w.rememberer()
	go func() {
		x, err := r.Look(ctx, name)
		w.post(func() {
			if err != nil || ctx.Err() != nil {
				return
			}
			hits := slices.DeleteFunc(slices.Clone(x.Hits), func(h desk.Hit) bool { return h.Kind != "matter" || h.Weak })
			got.Set(hits[:min(3, len(hits))])
		})
	}()
	ui.Show(func() bool { return len(got.Get()) > 0 }, func() {
		head(w.T.Memory.With(name))
		ui.Column().Style(card).Children(func() {
			ui.For(got.Get, func(h desk.Hit) string { return h.Ref }, func(h desk.Hit) {
				between(func() bool { l := got.Get(); return len(l) == 0 || l[0].Ref == h.Ref })
				pressable(h.Title, func() { w.openThing(h.Ref) }, func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
						ui.Text(h.Title).Style(strong, oneLine)
						ui.Text(h.Line).Style(small, oneLine)
					})
				})
			})
		})
	})
}

// passedOn is on the card of somebody with an account: what others say of
// them, and those they pass something on of.
func (w *webbing) passedOn(now func() desk.Known) {
	t := w.T.Heard
	theirs := func(key string) bool { return key != "" && now().Side(key).Key != "" }
	of := func() []desk.Heard {
		return slices.DeleteFunc(slices.Clone(w.web().Heard), func(h desk.Heard) bool { return !theirs(h.Is) })
	}
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		head(t.Told)
		ui.For(of, func(h desk.Heard) string { return h.ID }, func(h desk.Heard) {
			ui.For(func() []desk.Hearsay { l := w.heardOne(h.ID).Words; return l[:min(4, len(l))] }, func(x desk.Hearsay) string { return fmt.Sprint(x) }, func(x desk.Hearsay) { w.hearsayRow(h.ID, x) })
			ui.Row().Children(func() {
				button(t.NotThem, nil, bare, func() { w.onHeard(h.ID, "is", "", "") }).Label(t.NotThem + " " + h.Name).Disabled(w.locked)
			})
		})
	})
	from := func() []desk.Heard {
		return slices.DeleteFunc(slices.Clone(w.web().Heard), func(h desk.Heard) bool {
			return h.Is != "" || !slices.ContainsFunc(h.Via, func(p desk.Passer) bool { return theirs(p.Key) })
		})
	}
	ui.Show(func() bool { return len(from()) > 0 }, func() {
		head(t.Through(ui.Untrack(now).Name))
		ui.Row().Style(s.Gap(6), s.Wrap(true), s.Padding(4, 0)).Children(func() {
			ui.For(from, func(h desk.Heard) string { return h.ID + h.Name + h.Side }, func(h desk.Heard) {
				option(dotted(h.Name, h.Side), h.Name, false, func() { w.choose(heardMark + h.ID) })
			})
		})
	})
}

// outer is somebody only heard about, in the graph beside who passes it on.
type outer struct {
	spot
	id   string
	from pt
	by   string
}

const moonR = 14

// moons finds room for them, two at most beside one person, and tells how many
// there are in all. Who finds none is in the list.
func (w *webbing) moons(c *chart) (out []outer, all int) {
	list := slices.DeleteFunc(slices.Clone(w.web().Heard), func(h desk.Heard) bool {
		return h.Is != "" || w.in() != "" && h.Circle != w.in()
	})
	count, more := map[string]int{}, []spot{}
	for _, h := range list {
		for _, p := range h.Via {
			who := w.owner(p.Key).ID
			i := slices.IndexFunc(c.spots, func(x spot) bool { return x.k.ID == who })
			if who == "" || i < 0 || count[who] > 1 {
				continue
			}
			at, ok := moonAt(c, c.spots[i], h.Name, more)
			if !ok {
				continue
			}
			count[who]++
			more = append(more, at)
			out = append(out, outer{at, h.ID, pt{c.spots[i].x, c.spots[i].y}, who})
			break
		}
	}
	return out, len(list)
}

// moonAt looks for a free place around somebody, away from the middle first.
func moonAt(c *chart, by spot, name string, more []spot) (spot, bool) {
	out := math.Atan2(float64(by.y-c.cy), float64(by.x-c.cx))
	for _, far := range []float32{42, 58, 74} {
		for i := range 16 {
			turn := float64((i+1)/2) * math.Pi / 8
			if i%2 == 1 {
				turn = -turn
			}
			d := float64(by.r + far)
			x := spot{k: desk.Known{Name: name}, x: by.x + float32(math.Cos(out+turn)*d), y: by.y + float32(math.Sin(out+turn)*d), r: moonR}
			x.up = x.y < c.cy-c.ry*0.12
			if c.free(x, more) {
				return x, true
			}
		}
	}
	return spot{}, false
}

func (w *webbing) moonNode(x outer, bright func() bool) {
	h, id := ui.Untrack(func() desk.Heard { return w.heardOne(x.id) }), heardMark+x.id
	side, top := max(wide(h.Name), x.r*2+6), x.y-x.r
	if x.up {
		top -= nameHigh
	}
	ui.ButtonBase().Label(h.Name).Tooltip(dotted(w.T.Heard.Only, w.T.Heard.Reach(passers(h)))).OnClick(func() { w.choose(id) }).
		Style(s.Position(s.Absolute), s.Left(x.x-side/2), s.Top(top), s.Width(side), s.Direction(s.Vertical), s.Align(s.Center), s.Opacity(func() float32 {
			if bright() {
				return 1
			}
			return .3
		})).Children(func() {
		name := func() {
			ui.Text(h.Name).Style(s.FontSize(12), s.LineHeight(1.3), s.Height(nameHigh), s.MaxWidth(s.Fill), s.TextColor(s.Palette.TextMuted), oneLine)
		}
		if x.up {
			name()
		}
		dashed(h.Name, h.Circle, x.r*2)
		if !x.up {
			name()
		}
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
