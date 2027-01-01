package view

import (
	"context"
	"fmt"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// momentsShown are so many impressions before the rest is asked for.
const momentsShown = 4

// unsure is a value, with a word beside it where it is a guess.
func unsure(text, chip string) {
	if chip == "" {
		ui.Text(text).Style(s.FontSize(13), s.LineHeight(1.5), s.Grow(1), s.MinWidth(0))
		return
	}
	ui.Row().Style(s.Grow(1), s.MinWidth(0), s.Wrap(true), s.Gap(6), s.Align(s.Center)).Children(func() {
		ui.Text(text).Style(s.FontSize(13), s.LineHeight(1.5), s.DottedUnderline(true), s.DecorationColor(gray), s.UnderlineOffset(3), s.MaxWidth(s.Fill))
		pill(chip, tone{ink: s.Palette.TextMuted, tint: quiet})
	})
}

func (w *webbing) dayAgo(t time.Time) string { return w.since(t.Local().Format("2006-01-02")) }

// opens is a row of the card that opens under itself, one of all at a time.
func (w *webbing) opens(mark, label string, row, under func(), beside ...func()) {
	open := func() bool { return w.edit.Get() == mark }
	ui.Column().Style(s.NoShrink(true), s.Margin(0, -8), s.Radius(9), s.Background(func() s.Color {
		if open() {
			return quiet
		}
		return s.Transparent
	})).Children(func() {
		ui.Row().Style(s.Align(s.Center)).Children(func() {
			ui.ButtonBase().Label(label).Expanded(open).OnClick(func() {
				if w.edit.Peek() == mark {
					w.edit.Set("")
				} else {
					w.edit.Set(mark)
				}
			}).Style(s.Grow(1), s.MinWidth(0), s.Justify(s.Start), s.Align(s.Start), s.Gap(8), s.Padding(5, 8), s.Radius(9), s.Hover(s.Background(quiet))).Children(row)
			for _, x := range beside {
				x()
			}
		})
		ui.Show(open, func() { ui.Column().Style(s.Gap(6), s.Padding(2, 8, 10, 8)).Children(under) })
	})
}

// field is a line to write in, that is sent with return.
func (w *webbing) field(label, hint, text string, send func(string)) {
	v := ui.NewSignal(text)
	ui.TextInput(v).Placeholder(hint).OnSubmit(func() {
		if x := strings.TrimSpace(v.Peek()); x != "" {
			send(x)
		}
	}).Label(label).Disabled(w.locked).Style(s.Width(s.Fill), s.Height(30), s.Radius(10), s.FontSize(12.5), s.Background(paper))
}

func (w *webbing) quotes(list []desk.Quoted) {
	for _, q := range list {
		who := w.T.Recall.Them
		if q.Mine {
			who = w.T.Recall.You
		}
		ui.Text(who + q.Text).Style(small).Selectable()
	}
}

// where tells which chat something is from, and when.
func (w *webbing) where(app, name string, group bool, at time.Time) string {
	place := w.T.Net.Apps[app]
	if group && name != "" {
		place = dotted(place, w.T.Recall.In(name))
	}
	return dotted(place, at.Local().Format("2006-01-02"))
}

func (w *webbing) set(id, tag, text string) {
	w.edit.Set("")
	w.note(desk.Action{Do: desk.NoteSet, ID: id, Tag: tag, Text: text})
}

// recall is who somebody is, for a user who has forgotten.
func (w *webbing) recall(now func() desk.Known) {
	t := w.T.Recall
	ui.DynamicOn(func() desk.Gist { return now().Gist }, func(g desk.Gist) {
		if g.Text == "" {
			return
		}
		ui.Column().Style(s.Margin(10, 0, 0, 0)).Children(func() {
			w.opens("gist", t.Gist+" "+g.Text, func() { ui.Text(g.Text).Style(normal, s.Grow(1), s.MinWidth(0)) }, func() {
				w.field(t.Gist, "", g.Text, func(v string) { w.set(g.Key, "gist", v) })
				ui.Row().Children(func() { option(t.Delete, t.Delete+" "+t.Gist, false, func() { w.set(g.Key, "gist", "") }) })
			})
		})
	})
	all, adding := ui.NewSignal(false), ui.NewSignal(false)
	ui.Row().Style(s.Align(s.Center), s.Margin(14, 0, 2, 0)).Children(func() {
		ui.Text(t.Title).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.Grow(1), s.MinWidth(0))
		button(t.Note, icons.Plus, bare, func() { adding.Set(!adding.Peek()) }).Disabled(w.locked)
	})
	ui.Show(adding.Get, func() {
		ui.Column().Style(s.Padding(2, 0, 6, 0)).Children(func() {
			w.field(t.Note, t.Hint, "", func(v string) {
				adding.Set(false)
				w.set(ui.Untrack(now).Accounts[0].Key, "recall", v)
			})
		})
	})
	ui.For(func() []desk.Impression {
		l := now().Moments
		if !all.Get() {
			l = l[:min(momentsShown, len(l))]
		}
		return l
	}, func(x desk.Impression) string { return fmt.Sprint(x) }, w.moment)
	ui.Show(func() bool { return len(now().Moments) > momentsShown }, func() {
		ui.Row().Children(func() {
			button(func() string {
				if all.Get() {
					return t.Less
				}
				return t.More(len(now().Moments) - momentsShown)
			}, nil, bare, func() { all.Set(!all.Peek()) })
		})
	})
}

func (w *webbing) moment(x desk.Impression) {
	t, text := w.T.Recall, x.Text
	if !x.Sure {
		text = t.Likely + " " + text
	}
	w.opens("moment|"+x.ID, x.Text, func() {
		ui.Box().Style(s.Width(4), s.Height(4), s.Radius(2), s.Margin(8, 2, 0, 0), s.Background(gray), s.NoShrink(true))
		unsure(text, "")
		ui.Text(func() string { return w.dayAgo(x.At) }).Style(small, s.NoWrap(true), s.NoShrink(true))
	}, func() {
		w.quotes(x.Quote)
		from := w.where(x.App, x.Where, x.Group, x.At)
		if x.By == "said" {
			from = dotted(t.Own, x.At.Local().Format("2006-01-02"))
		}
		ui.Text(from).Style(small)
		w.field(t.Change, "", x.Text, func(v string) { w.set(x.ID, "moment", v) })
		ui.Row().Style(s.Gap(6), s.Wrap(true)).Children(func() {
			if !x.First {
				option(t.First, t.First+" "+x.Text, false, func() { w.set(x.ID, "moment-first", "") }).Disabled(w.locked)
			}
			option(t.Delete, t.Delete+" "+x.Text, false, func() { w.set(x.ID, "moment", "") }).Disabled(w.locked)
		})
	})
}

// reach is how to call or write to somebody.
func (w *webbing) reach(now func() desk.Known) {
	t := w.T.Recall
	current := func() []desk.Number {
		return slices.DeleteFunc(slices.Clone(now().Contacts), func(x desk.Number) bool { return x.Old })
	}
	ui.Show(func() bool { return len(current()) > 0 }, func() {
		head(t.Reach)
		ui.For(current, func(x desk.Number) string { return fmt.Sprint(x) }, func(x desk.Number) {
			w.given("contact", x, t.Maybe, ui.Untrack(now).Contacts, func() {
				button(t.Copy, nil, bare, func() {
					mygo.Clipboard.WriteText(x.Text)
					w.say(ui.Toast{Title: w.T.Copied})
				}).Label(t.Copy + " " + x.Text)
			})
		})
	})
}

// given is one thing somebody said of themselves: a click shows in which words
// and when, and lets it be changed. all has the earlier ones, too.
func (w *webbing) given(tag string, x desk.Number, guess string, all []desk.Number, beside ...func()) {
	t, text := w.T.Recall, w.sayOf(x)
	if x.Sure {
		guess = ""
	}
	from := w.where(x.App, x.Where, x.Group, x.At)
	if x.By == "said" {
		from = dotted(t.Own, x.At.Local().Format("2006-01-02"))
	}
	w.opens(tag+"|"+x.ID, t.Whats[x.What]+" "+text, func() {
		ui.Text(t.Whats[x.What]).Style(s.FontSize(13), s.LineHeight(1.5), s.TextColor(s.Palette.TextMuted), s.Width(partWide), s.NoShrink(true))
		if x.What != "habit" {
			unsure(text, guess)
			return
		}
		// Sessions go by it, so it says at once where it is from.
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(text).Style(s.FontSize(13), s.LineHeight(1.5))
			ui.Text(from).Style(s.FontSize(11.5), s.LineHeight(1.45), s.TextColor(s.Palette.TextMuted))
		})
	}, func() {
		w.quotes(x.Quote)
		if x.What != "habit" {
			ui.Text(from).Style(small)
		}
		for _, y := range all {
			if y.Old && y.What == x.What {
				ui.Text(dotted(t.Before, y.Text, y.At.Local().Format("2006-01-02"))).Style(small, digits).Selectable()
			}
		}
		w.field(t.Change, "", text, func(v string) { w.set(x.ID, tag, v) })
		ui.Row().Style(s.Gap(6), s.Wrap(true)).Children(func() {
			no := t.Delete
			if !x.Sure {
				no = t.IsNot
				option(t.Is, t.Is+" "+text, false, func() { w.set(x.ID, tag, x.Text) }).Disabled(w.locked)
			}
			option(no, no+" "+text, false, func() { w.set(x.ID, tag, "") }).Disabled(w.locked)
		})
	}, beside...)
}

// about is a birthday and a company, as far as they are known.
func (w *webbing) about(now func() desk.Known) {
	list := func() []desk.Number {
		return slices.DeleteFunc(slices.Clone(now().Own), func(x desk.Number) bool { return x.Old || x.What == "habit" })
	}
	clock := func() string {
		at, ok := there(now(), w.now.Get())
		if !ok {
			return ""
		}
		if at.Format(time.DateOnly) != w.now.Get().Local().Format(time.DateOnly) {
			return w.T.Dates.Day(at) + " " + at.Format("15:04")
		}
		return at.Format("15:04")
	}
	ui.Show(func() bool { return len(list()) > 0 || clock() != "" }, func() {
		head(w.T.Recall.About)
		ui.Show(func() bool { return clock() != "" }, func() {
			ui.Row().Style(s.Gap(6), s.Padding(4, 0)).Children(func() {
				ui.Text(w.T.Recall.There).Style(s.FontSize(13), s.LineHeight(1.5), s.TextColor(s.Palette.TextMuted), s.Width(partWide), s.NoShrink(true))
				ui.Text(func() string {
					k, city, guess := now(), "", ""
					for _, x := range k.Sides {
						if city == "" {
							city = x.Of("city").Text
						}
					}
					if k.ZoneGuess {
						guess = w.T.Recall.Likely
					}
					return dotted(clock(), strings.TrimSpace(guess+" "+city))
				}).Style(s.FontSize(13), s.LineHeight(1.5), digits)
			})
		})
		ui.For(list, func(x desk.Number) string { return fmt.Sprint(x) }, func(x desk.Number) {
			w.given("own", x, w.T.Recall.Likely, ui.Untrack(now).Own)
		})
	})
}

// habits are how somebody wants to be written to in one app.
func (w *webbing) habits(id, app string) func() []desk.Number {
	return func() []desk.Number {
		return slices.DeleteFunc(slices.Clone(w.person(id).Own), func(x desk.Number) bool { return x.What != "habit" || x.App != app })
	}
}

// addReach is where a number, a birthday and the like are written down by hand.
func (w *webbing) addReach(now func() desk.Known) {
	t := w.T.Recall
	ui.Text(dotted(t.Reach, t.About)).Style(small, s.Margin(10, 0, 0, 0))
	whats := []string{"phone", "email", "birthday", "company", "habit"}
	if slices.ContainsFunc(ui.Untrack(now).Sides, func(x desk.Side) bool { return x.App == "lark" }) {
		whats = slices.Delete(whats, 3, 4) // a colleague
	}
	for _, what := range whats {
		ui.Box().Style(s.Margin(4, 0, 0, 0)).Children(func() {
			w.field(t.Reach+" "+t.Whats[what], dotted(t.Whats[what], t.Hints[what]), "", func(v string) { w.set(ui.Untrack(now).Accounts[0].Key, what, v) })
		})
	}
}

// matters are those with somebody, read once for the whole card.
func (w *webbing) matters(id string) *ui.Signal[dealings] {
	got := ui.NewSignalFunc(dealings{}, func(a, b dealings) bool { return reflect.DeepEqual(a, b) })
	if !ui.Untrack(w.remembers) {
		return got
	}
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	r := w.rememberer()
	go func() {
		x, err := r.Things(ctx, id)
		if err != nil {
			return
		}
		now := dealings{Things: x, Read: true}
		if x.Total > 0 { // an older shikigami has no map: the list alone, then
			now.Map, _ = r.Around(ctx, "person", id)
		}
		w.post(func() {
			if ctx.Err() == nil {
				got.Set(now)
			}
		})
	}()
	return got
}

// unsettled is what is still open with somebody and not on the small map: whom
// it waits for, and since when.
func (w *webbing) unsettled(got *ui.Signal[dealings]) {
	open := func() []desk.Thing {
		l := slices.DeleteFunc(got.Get().undrawn(), func(x desk.Thing) bool { return x.State != "waits" || x.Quiet })
		return l[:min(3, len(l))]
	}
	ui.Show(func() bool { return len(open()) > 0 }, func() {
		head(w.T.Recall.Open)
		ui.For(open, func(x desk.Thing) string { return fmt.Sprint(x.ID, x.Title, x.Waits, x.To) }, func(x desk.Thing) {
			whom := w.T.Daily.WaitsYou
			if x.Waits != "me" && x.Waits != "" {
				whom = w.T.Daily.Waits(x.Waits)
			}
			ui.ButtonBase().Label(x.Title).OnClick(func() { w.openThing(x.ID) }).Style(s.NoShrink(true), s.Margin(0, -8), s.Justify(s.Start), s.Align(s.Start), s.Gap(8), s.Padding(5, 8), s.Radius(9), s.Hover(s.Background(quiet))).Children(func() {
				ui.Text(whom).Style(s.FontSize(13), s.LineHeight(1.5), s.TextColor(s.Palette.TextMuted), s.Width(partWide), s.NoShrink(true), oneLine)
				ui.Text(x.Title).Style(s.FontSize(13), s.LineHeight(1.5), s.Grow(1), s.MinWidth(0), oneLine)
				ui.Text(func() string { return w.dayAgo(x.To) }).Style(small, s.NoWrap(true), s.NoShrink(true))
			})
		})
	})
}

// rest is behind one line: what is seldom needed on a card.
func (w *webbing) rest(fn func()) {
	open := ui.NewSignal(false)
	ui.ButtonBase().Label(w.T.Recall.Rest).Expanded(open.Get).OnClick(func() { open.Set(!open.Peek()) }).
		Style(s.NoShrink(true), s.Justify(s.Start), s.Align(s.Center), s.Gap(8), s.Margin(12, -8, 0, -8), s.Padding(7, 8), s.Radius(9), s.Hover(s.Background(quiet))).Children(func() {
		ui.Text(w.T.Recall.Rest).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.TextColor(accent), s.Grow(1))
		ui.DynamicOn(open.Get, func(up bool) {
			icon := icons.ChevronRight
			if up {
				icon = icons.ChevronDown
			}
			ui.Icon(icon).Style(s.Width(14), s.Height(14), s.TextColor(s.Palette.TextMuted), s.NoShrink(true))
		})
	})
	ui.Show(open.Get, fn)
}

var idle = regexp.MustCompile(`(?i)那个人|那个|那位|这个人|的人|是谁|谁|哪个|上次|来着|有个|一个|我的|的|是|了|吗|呢|去|在|和|\b(?:the one|who|is|the|one|that|was|a|an|to|in|of|with|and|he|she|they|quien|el|la|que|de|en|un|una)\b|quién|誰|人|の|は|が|に|を|と`)

// traces are the pieces of a sentence to look for: pairs of characters where
// words have no space between them.
func traces(q string) (out []string) {
	for _, part := range strings.FieldsFunc(idle.ReplaceAllString(strings.ToLower(q), " "), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		c := []rune(part)
		if !slices.ContainsFunc(c, func(r rune) bool { return unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana) }) {
			if len(c) > 1 {
				out = append(out, part)
			}
			continue
		}
		for i := range len(c) - 1 {
			out = append(out, string(c[i:i+2]))
		}
	}
	return out
}

// brought is the impression that fits what is looked for: the words as they are,
// or else most of their pieces.
func brought(k desk.Known, q string) string {
	if q = strings.TrimSpace(q); q == "" {
		return ""
	}
	best, most := "", 0
	pieces := traces(q)
	look := func(line, more string) bool {
		if matches(line, q) {
			best = line
			return true
		}
		n := 0
		for _, p := range pieces {
			if matches(line+" "+more, p) {
				n++
			}
		}
		if n > most {
			best, most = line, n
		}
		return false
	}
	for _, x := range k.Moments {
		more := ""
		for _, y := range x.Quote {
			more += " " + y.Text
		}
		if look(x.Text, more) {
			return best
		}
	}
	if k.Gist.Text != "" && look(k.Gist.Text, "") {
		return best
	}
	if len(pieces) < 2 || most*2 < len(pieces) {
		return ""
	}
	return best
}

// recalls tells whether a sentence is about something that somebody is
// remembered by.
func (m *Model) recalls(q string) bool {
	n := m.snap.Peek().Net
	return n != nil && slices.ContainsFunc(n.People, func(k desk.Known) bool { return brought(k, q) != "" })
}

// monthDay is the day of a birthday; none for one of the lunar calendar, which
// is another day every year.
func monthDay(text string) (month, day int) {
	if _, err := fmt.Sscanf(text, "%d-%d", &month, &day); err != nil || month < 1 || month > 12 {
		return 0, 0
	}
	return month, day
}

// sayOf writes out what somebody said of themselves.
func (m *Model) sayOf(x desk.Number) string {
	if x.What == "birthday" {
		if month, day := monthDay(x.Text); month > 0 {
			return m.T.Recall.Day(month, day)
		}
	}
	return x.Text
}

// there is what the clock of somebody shows at that time. False: their city is
// not known, or the clock shows the same as here.
func there(k desk.Known, at time.Time) (time.Time, bool) {
	if k.Zone == "" {
		return at, false
	}
	zone, err := time.LoadLocation(k.Zone)
	if err != nil {
		return at, false
	}
	x := at.In(zone)
	_, a := x.Zone()
	_, b := at.Local().Zone()
	return x, a != b
}

// night says that a question goes out while it is night for them.
func (m *Model) night(f desk.Follow) string {
	x := m.snap.Get()
	if x.Net == nil || f.Who == "" {
		return ""
	}
	for _, k := range x.Net.People {
		if k.Side(f.Who).Key == "" {
			continue
		}
		at, ok := there(k, f.Due)
		if !ok || at.Hour() >= 8 && at.Hour() < 22 {
			return ""
		}
		if k.ZoneGuess {
			return dotted(m.T.Recall.Night(at.Format("15:04")), m.T.Recall.Likely)
		}
		return m.T.Recall.Night(at.Format("15:04"))
	}
	return ""
}
