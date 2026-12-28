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

func head(text string) {
	ui.Text(text).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.LineHeight(1.4), s.Margin(20, 0, 4, 0))
}

func bullet(text string) {
	ui.Row().Style(s.Gap(8), s.Align(s.Start), s.Padding(2, 0)).Children(func() {
		ui.Box().Style(s.Width(4), s.Height(4), s.Radius(2), s.Margin(8, 0, 0, 2), s.Background(gray), s.NoShrink(true))
		ui.Text(text).Style(normal, s.Grow(1), s.MinWidth(0))
	})
}

// top is the head of a card.
func (w *webbing) cardTop(key string, name func() string, under func()) {
	ui.Row().Style(s.Gap(13), s.Align(s.Center)).Children(func() {
		w.portrait(key, ui.Untrack(name), false, 52)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(3)).Children(func() {
			ui.Text(name).Style(s.FontSize(18), s.FontWeight(s.Semibold), s.LineHeight(1.3), oneLine).Selectable()
			under()
		})
		if key != "me" {
			iconButton(icons.X, w.T.Net.Close, func() { w.choose("") })
		}
	})
}

// mine is the card while nobody is chosen.
func (w *webbing) mine() {
	t := w.T.Net
	w.cardTop("me", func() string { return t.Me }, func() {
		ui.Text(func() string {
			me := desk.Side{Parts: w.web().Me}
			return dotted(me.Of("title").Text, me.Of("city").Text, me.Of("office").Text)
		}).Style(small)
	})
	head(w.T.People)
	ui.Text(func() string {
		work, life, second := 0, 0, 0
		for _, k := range w.web().People {
			switch {
			case k.Degree != 1:
				second++
			default:
				if k.In(desk.Work) {
					work++
				}
				if k.In(desk.Life) {
					life++
				}
			}
		}
		return t.Count(work, life, second)
	}).Style(normal)
	ui.Text(t.Hint).Style(small, s.Margin(8, 0, 0, 0))
	ui.Column().Style(s.Margin(14, 0, 0, 0)).Children(func() {
		for _, x := range []string{"title", "team", "boss", "city", "office"} {
			w.part("me", x, desk.Work, func() desk.Part { return desk.Side{Parts: w.web().Me}.Of(x) })
		}
	})
}

// card is everything about one person, each circle for itself.
func (w *webbing) card(id string) {
	t := w.T.Net
	now := func() desk.Known { return w.person(id) }
	w.cardTop(id, func() string { return now().Name }, func() {
		ui.Row().Style(s.Gap(6), s.Wrap(true), s.Align(s.Center)).Children(func() {
			ui.For(func() []desk.Circle {
				return slices.DeleteFunc(slices.Clone(circles[1:]), func(c desk.Circle) bool { return !now().In(c) })
			}, func(c desk.Circle) desk.Circle { return c }, func(c desk.Circle) { pill(w.circleName(c), circleInk[c]) })
			ui.Text(func() string {
				var out []string
				for _, h := range now().Accounts {
					if app := t.Apps[h.App]; !slices.Contains(out, app) {
						out = append(out, app)
					}
				}
				return dotted(out...)
			}).Style(small, oneLine)
		})
	})
	// The way from the user to them.
	ui.Column().Style(s.Margin(14, 0, 0, 0), s.Padding(9, 12), s.Gap(2), s.Radius(10), s.Background(quiet)).Children(func() {
		type hopper struct{ ID, Name string }
		ui.DynamicOn(func() hopper { k := w.person(now().Via); return hopper{k.ID, k.Name} }, func(via hopper) {
			ui.Row().Style(s.Gap(7), s.Wrap(true), s.Align(s.Center)).Children(func() {
				hop := func(name string, do func()) {
					ui.ButtonBase().Label(name).OnClick(do).Children(func() { ui.Text(name).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.NoWrap(true)) })
				}
				arrow := func() { ui.Text("→").Style(small) }
				hop(t.Me, func() { w.choose("") })
				arrow()
				if via.ID != "" {
					hop(via.Name, func() { w.choose(via.ID) })
					arrow()
				}
				ui.Text(func() string { return now().Name }).Style(s.FontSize(13), s.FontWeight(s.Semibold), oneLine)
			})
		})
		ui.Text(func() string { return w.degree(now()) }).Style(small)
	})
	ui.For(func() []string {
		var out []string
		for _, x := range now().Sides {
			out = append(out, x.Key)
		}
		return out
	}, func(k string) string { return k }, func(k string) { w.side(id, func() desk.Side { return now().Side(k) }) })
	w.hands(func(m desk.Matter) bool { return m.Who != "" && now().Side(m.Who).Key != "" }, func(m desk.Matter) string {
		return find(w.web().Web.Sessions, func(x desk.Worker) bool { return x.ID == m.Session }).Name
	})
	w.accounts(now)
	head(t.WillDo)
	ui.DynamicOn(func() string { return strings.Join(w.manners(now()), "\n") }, func(all string) {
		for _, x := range strings.Split(all, "\n") {
			bullet(x)
		}
	})
}

// manners is what follows from the card.
func (w *webbing) manners(k desk.Known) (out []string) {
	r := w.T.Net.Rules
	if k.Degree != 1 {
		out = append(out, r["second"])
	} else if k.In(desk.Work) {
		out = append(out, r[find(k.Sides, func(x desk.Side) bool { return x.App == "lark" }).Of("near").Text])
	}
	switch {
	case both(k):
		out = append(out, r["both"])
	case k.In(desk.Work):
		out = append(out, r["work"])
	case k.In(desk.Life):
		out = append(out, r["life"])
	}
	if k.In(desk.Fans) {
		out = append(out, r["fans"])
	}
	return out
}

func (w *webbing) side(id string, now func() desk.Side) {
	t, x := w.T.Net, ui.Untrack(now)
	circle := func() desk.Circle { return now().Circle }
	ui.Column().Style(s.NoShrink(true)).Children(func() {
		ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Margin(20, 0, 4, 0), s.MinHeight(28)).Children(func() {
			ui.Text(func() string { return w.circleName(circle()) }).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.NoWrap(true))
			ui.Text(cmp.Or(t.Apps[x.App], x.App)).Style(small, s.Grow(1), s.MinWidth(0), oneLine)
			if x.App != "lark" {
				ui.DynamicOn(circle, func(c desk.Circle) {
					to, label := desk.Fans, t.ToFans
					if c == desk.Fans {
						to, label = desk.Life, t.ToLife
					}
					button(label, nil, bare, func() { w.note(desk.Action{Do: desk.NoteMove, ID: x.Key, Tag: string(to)}) }).Disabled(w.locked)
				})
			}
		})
		whats, talk := []string{"relation", "met", "city", "about"}, []string{"tone"}
		if x.App == "lark" {
			whats, talk = []string{"title", "team", "boss", "city", "office", "near"}, []string{"tone", "care"}
		}
		for _, what := range whats {
			w.part(x.Key, what, x.Circle, func() desk.Part { return now().Of(what) })
		}
		ui.Show(func() bool { return len(now().Duties) > 0 }, func() {
			ui.Row().Style(s.Gap(8), s.Align(s.Start), s.Padding(7, 0)).Children(func() {
				ui.Text(t.Duties).Style(s.FontSize(13), s.TextColor(s.Palette.TextMuted), s.LineHeight(1.5), s.Width(partWide), s.NoShrink(true))
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
					ui.For(func() []desk.Duty { return now().Duties }, func(d desk.Duty) string { return fmt.Sprint(d) }, func(d desk.Duty) {
						text := d.Text
						if !d.Sure {
							text = w.T.Guessed(text)
						}
						ui.Text(text).Style(normal).Selectable()
					})
				})
			})
		})
		head(t.HowTo)
		for _, what := range talk {
			w.part(x.Key, what, x.Circle, func() desk.Part { return now().Of(what) })
		}
		ui.DynamicOn(func() string { return t.Egs[now().Of("tone").Text] }, func(eg string) {
			if eg == "" {
				return
			}
			ui.Column().Style(s.Margin(6, 0, 4, 0), s.Padding(10, 14), s.Gap(4), s.Background(quiet), s.Radius(12)).Children(func() {
				ui.Text(eg).Style(normal)
				ui.Text(func() string { return t.Example(w.person(id).Name) }).Style(small)
			})
		})
		w.trust(x)
		ui.Show(func() bool { return now().Learn != nil }, func() {
			ui.Row().Style(s.Gap(8), s.Padding(8, 0, 2, 0)).Children(func() {
				ui.Text(t.Study).Style(normal, s.Grow(1), s.MinWidth(0))
				w.study(now)
			})
			ui.Text(t.StudySub).Style(small)
		})
	})
}

const partWide = 84

// part is one thing about somebody, and where it is from. A click offers other
// values under it; a guess can be confirmed as it is.
func (w *webbing) part(key, what string, circle desk.Circle, now func() desk.Part) {
	t, label := w.T.Net, w.T.Net.Parts[what]
	mark := key + "|" + what
	set := func(text, boss string) {
		w.edit.Set("")
		w.note(desk.Action{Do: desk.NoteSet, ID: key, Tag: what, Text: text, Person: boss})
	}
	names := w.names(what)
	words := func(p desk.Part) string { return cmp.Or(names[p.Text], p.Text) }
	open := func() bool { return w.edit.Get() == mark }
	ui.Column().Style(s.NoShrink(true), s.Margin(0, -8), s.Radius(9), s.Background(func() s.Color {
		if open() {
			return quiet
		}
		return s.Transparent
	})).Children(func() {
		ui.DynamicOn(now, func(p desk.Part) {
			text := words(p)
			ui.Row().Style(s.Align(s.Start)).Children(func() {
				ui.ButtonBase().Label(label+" "+cmp.Or(text, t.Add)).Disabled(w.locked).Expanded(open).OnClick(func() {
					if w.edit.Peek() == mark {
						w.edit.Set("")
					} else {
						w.edit.Set(mark)
					}
				}).Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Align(s.Start), s.Gap(8), s.Padding(6, 8), s.Radius(9), s.Hover(s.Background(quiet))).Children(func() {
					ui.Text(label).Style(s.FontSize(13), s.LineHeight(1.5), s.TextColor(s.Palette.TextMuted), s.Width(partWide), s.NoShrink(true))
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						if text == "" {
							ui.Text(t.Unknown).Style(s.FontSize(13), s.LineHeight(1.5), s.TextColor(s.Palette.TextMuted))
							return
						}
						e := ui.Text(text).Style(s.FontSize(13), s.LineHeight(1.5))
						from := t.By[p.By]
						if !p.Sure {
							e.Style(s.DottedUnderline(true), s.DecorationColor(gray), s.UnderlineOffset(3))
							from = t.Perhaps + from
						}
						if from != "" {
							ui.Text(from).Style(s.FontSize(11.5), s.LineHeight(1.45), s.TextColor(s.Palette.TextMuted))
						}
					})
				})
				if text != "" && !p.Sure {
					iconButton(icons.Check, t.Confirm+" "+label, func() { set(p.Text, p.To) }).Disabled(w.locked)
				}
			})
			ui.Show(open, func() { w.choices(label, what, key, circle, p, set) })
		})
	})
}

// option is a round button with one value.
func option(text, label string, on bool, do func()) ui.Element {
	ink, edge := s.Color(s.Palette.Text), s.Color(s.Palette.BorderStrong)
	if on {
		ink, edge = accent, accent
	}
	b := ui.ButtonBase().Label(label).Style(s.Height(28), s.Padding(0, 12), s.Radius(14), s.BorderWidth(1), s.BorderColor(edge), s.Background(paper), s.Hover(s.Background(s.Palette.SurfaceHover)), s.MaxWidth(s.Fill))
	if do != nil {
		b.OnClick(do)
	}
	b.Children(func() { ui.Text(text).Style(s.FontSize(12.5), s.TextColor(ink), oneLine) })
	return b
}

func (w *webbing) choices(label, what, key string, circle desk.Circle, p desk.Part, set func(text, boss string)) {
	t, names := w.T.Net, w.names(what)
	ui.Row().Style(s.Wrap(true), s.Gap(6), s.Padding(2, 8, 10, 8)).Children(func() {
		switch {
		case what == "boss":
			option(t.Me, t.Me, p.To == "me", func() { set(t.Me, "me") })
			leads := w.colleagues(key)
			for _, x := range leads[:min(len(leads), 5)] {
				option(x.Name, label+" "+x.Name, p.To == x.Key, func() { set(x.Name, x.Key) })
			}
			if len(leads) > 5 {
				option(t.Other+"…", label+" "+t.Other, false, nil).Menu(func(menu *ui.Menu) {
					for _, x := range leads[5:min(len(leads), 45)] {
						menu.Item(x.Name).Checked(p.To == x.Key).OnClick(func() { set(x.Name, x.Key) })
					}
				})
			}
		case names != nil:
			for _, v := range ordered(what) {
				option(names[v], names[v], p.Text == v, func() { set(v, "") })
			}
		default:
			list := w.common(what, circle)
			if p.Text != "" && !slices.Contains(list, p.Text) {
				list = append([]string{p.Text}, list...)
			}
			for _, v := range list {
				option(v, label+" "+v, p.Text == v, func() { set(v, "") })
			}
		}
		if what != "boss" && what != "near" && what != "care" {
			v := ui.NewSignal("")
			ui.TextInput(v).Placeholder(t.Other).OnSubmit(func() {
				if x := strings.TrimSpace(v.Peek()); x != "" {
					set(x, "")
				}
			}).Label(label).Style(s.Width(112), s.Height(28), s.Radius(14), s.FontSize(12.5), s.Background(paper))
		}
		if p.Text != "" {
			option(t.Clear, t.Clear+" "+label, false, func() { set("", "") })
		}
	})
}

// common are the values that others of the circle have, the most frequent
// first.
func (w *webbing) common(what string, circle desk.Circle) []string {
	count := map[string]int{}
	var list []string
	if what == "relation" && circle == desk.Life {
		list = slices.Clone(w.T.Net.Relations)
	}
	fixed := len(list)
	for _, k := range ui.Untrack(w.web).People {
		for _, x := range k.Sides {
			if p := x.Of(what); x.Circle == circle && p.Text != "" && len([]rune(p.Text)) <= 12 {
				if count[p.Text]++; !slices.Contains(list, p.Text) {
					list = append(list, p.Text)
				}
			}
		}
	}
	slices.SortStableFunc(list[fixed:], func(a, b string) int { return count[b] - count[a] })
	return list[:min(len(list), 5)]
}

// colleagues are those somebody may report to; who has people already goes
// first.
func (w *webbing) colleagues(key string) (out []desk.Side) {
	leads := map[string]int{}
	for _, k := range ui.Untrack(w.web).People {
		for _, x := range k.Sides {
			if x.App != "lark" || x.Key == key {
				continue
			}
			out = append(out, x)
			leads[x.Of("boss").To]++
		}
	}
	slices.SortStableFunc(out, func(a, b desk.Side) int { return leads[b.Key] - leads[a.Key] })
	return out
}
