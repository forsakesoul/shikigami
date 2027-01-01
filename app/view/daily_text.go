package view

import (
	"cmp"
	"context"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/words"
)

// The report as a text that is read from top to bottom: blocks with numbered
// sentences. The page draws it, and a copy of it says the same.

var splits = []string{"project", "person", "group"}

// block is what belongs to one project, person or group.
type block struct {
	subject
	parts []part
	n     int
}

// part is what belongs to one part of it. Topic is empty where there is only
// one.
type part struct {
	topic string
	list  []desk.Handled
}

// blocks puts matters together, the largest block first. What has no project
// goes by what it is about. A part or a block of its own takes two.
func blocks(all []desk.Handled, kind, rest string, names map[string]string) (out []block) {
	at := map[subject]int{}
	last := block{subject: subject{Name: rest}}
	for _, k := range all {
		of := map[string]subject{"project": {kind, k.Project, cmp.Or(names[k.Project], k.Project)}, "person": {kind, k.Person, k.Name}, "group": {kind, k.Room, cmp.Or(k.Where, k.Name)}}[kind]
		b, topic := &last, k.Topic
		if of.Key == "" {
			if of = (subject{}); kind == "project" {
				of.Name, topic = topic, ""
			}
		}
		if of != (subject{}) {
			id := of
			if of.Key != "" {
				id.Name = ""
			}
			i, seen := at[id]
			if !seen {
				i = len(out)
				at[id], out = i, append(out, block{subject: of})
			}
			b = &out[i]
			b.Name = cmp.Or(b.Name, of.Name)
		}
		b.n++
		i := slices.IndexFunc(b.parts, func(p part) bool { return p.topic == topic })
		if i < 0 {
			i = len(b.parts)
			b.parts = append(b.parts, part{topic: topic})
		}
		b.parts[i].list = append(b.parts[i].list, k)
	}
	out = slices.DeleteFunc(out, func(b block) bool {
		alone := b.Key == "" && b.n == 1
		if alone {
			last.n++
			last.parts = append(last.parts, b.parts...)
		}
		return alone
	})
	slices.SortStableFunc(out, func(a, b block) int { return b.n - a.n })
	if last.n > 0 {
		out = append(out, last)
	}
	for i := range out {
		b := &out[i]
		var parts []part
		other := part{topic: rest}
		for _, p := range b.parts {
			if len(p.list) == 1 || p.topic == "" {
				other.list = append(other.list, p.list...)
			} else {
				parts = append(parts, p)
			}
		}
		slices.SortStableFunc(parts, func(a, b part) int { return len(b.list) - len(a.list) })
		if len(other.list) > 0 {
			parts = append(parts, other)
		}
		// With few of them a heading for each only makes it longer.
		if b.n < fewTopics || len(parts) == 1 {
			one := part{}
			for _, p := range parts {
				one.list = append(one.list, p.list...)
			}
			parts = []part{one}
		}
		b.parts = parts
	}
	return out
}

const fewTopics = 5

// textOf is the matters that belong into the text.
func textOf(x dayView) []desk.Handled {
	return only(x.Matters, func(k desk.Handled) bool { return !k.Minor && (!k.Life || x.Of.Key != "") })
}

// sentence is a matter in one, and how it stands: one word for that and no
// more, so that nobody has to ask which of them counts. What the user or
// somebody else has to do comes before how far it got.
func (m *Model) sentence(k desk.Handled) string {
	t := m.T.Daily
	text := cmp.Or(k.Outcome, k.Title)
	if !k.Whole { // from before each was a sentence
		text = dotted(k.Title, k.Outcome)
	}
	text = strings.TrimRight(text, "。.")
	if isDone(k) && m.endedOn(k.Fate) != "" || !isDone(k) && (k.Waits != "" || k.Quiet) {
		return text // that says more than how far it had got by then
	}
	if stage := t.Stages[k.Stage]; stage != "" && !slices.ContainsFunc(strings.Split(t.StageSaid[k.Stage], "|"), func(w string) bool { return strings.Contains(strings.ToLower(text), w) }) {
		text += t.Comma + stage
	}
	return text
}

// left says what is still to come, empty where the sentence has it.
func (m *Model) left(k desk.Handled) string {
	t := m.T.Daily
	switch {
	case isDone(k):
		return m.endedOn(k.Fate)
	case waitsMe(k):
		return t.WaitsYou
	case k.Quiet:
		return t.NoNews
	case k.Waits != "":
		return t.Waits(k.Waits)
	case k.Stage != "":
		return ""
	}
	return t.Going
}

func (m *Model) report(x dayView) {
	t := m.T.Daily
	if x.Old {
		ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(quiet), s.NoShrink(true)).Children(func() {
			ui.Icon(icons.Unplug).Style(s.Width(16), s.Height(16), s.TextColor(gray), s.NoShrink(true))
			ui.Text(t.Old).Style(small, s.Grow(1), s.MinWidth(0))
		})
	}
	if x.Year != 0 && !x.Old && x.Of.Key == "" {
		m.lookBack(x)
	}
	m.top(x)
	open := openOf(x)
	if len(x.Matters)+len(x.Decided)+len(x.Lapsed)+len(x.Open)+len(x.Steps) == 0 {
		title, sub := t.Quiet, ""
		switch {
		case x.Gone:
			title, sub = t.NotKept, t.NotKeptSub
		case x.Of.Key != "":
		case x.Span != "":
			title = t.QuietWeek
		case x.Sent > 0 && x.Trouble == "":
			title = t.Making
		case x.Sent > 0:
			title = t.Unmade
		case x.Day == x.Today:
			title, sub = t.QuietToday, t.QuietSub
		}
		nothing(icons.BookOpen, title, sub, nil)
		m.source(x)
		return
	}
	all := textOf(x)
	m.onYou(append(only(all, waitsMe), only(open, waitsMe)...), x)
	m.text(only(all, func(k desk.Handled) bool { return !waitsMe(k) }), x)
	m.also(x)
	m.source(x)
}

// openOf is what was open beside the matters.
func openOf(x dayView) (out []desk.Handled) {
	for _, k := range x.Open {
		h := desk.Handled{ID: k.Key, Title: k.Text, State: k.State, Waits: k.Waits, From: k.Since, To: k.Since, Session: k.Session, SessionName: k.Name, Project: k.Project, Person: k.Person, Room: k.Room, Fate: k.Fate}
		if !strings.HasPrefix(k.Key, "b:") { // the others are answered where they were asked
			h.Key = ""
		}
		out = append(out, h)
	}
	return out
}

// top is which days it is about, how to get to others, and the one sentence.
func (m *Model) top(x dayView) {
	t, tag := m.T.Daily, m.T.Locale
	ui.Column().Style(card).Children(func() {
		if x.Of.Key == "" {
			ui.Column().Style(s.Padding(14, 14), s.Gap(12)).Children(func() {
				i := 0
				if x.Span != "" {
					i = 1
				}
				at := ui.NewSignal(i)
				ui.Row().Children(func() {
					ui.Segmented(at, t.Spans[:]...).Label(t.Title).OnChange(func() {
						if at.Peek() == 1 {
							m.readWeek("")
						} else {
							m.readDay("")
						}
					}).Disabled(x.Old)
				})
				if x.Span != "" {
					m.weeks(x)
				} else {
					m.weekOf(x)
				}
			})
			line()
		}
		ui.Column().Style(s.Padding(16, 20)).Children(func() {
			day := words.DayOf(tag, dateOf(x.Day))
			switch {
			case x.Span != "":
				day = t.Between(words.DateOf(tag, dateOf(x.From)), words.DateOf(tag, dateOf(x.To)))
			case x.Day == x.Today:
				day = t.Now + " · " + day
			}
			if x.Of.Key == "" {
				ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true)).Children(func() {
					ui.Text(day).Style(small)
					if n := x.Days[x.Day]; x.Span == "" && n > 0 {
						pill(t.N(n), toneAccent)
					}
				})
			} else {
				m.turns(x, day)
			}
			head := x.Headline
			if head == "" && len(x.Matters) > 0 {
				head = t.Did(len(textOf(x)))
			}
			if x.Of.Key == "" && head != "" {
				ui.Text(head).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.LineHeight(1.4), s.Margin(4, 0, 0, 0)).Selectable()
			}
			switch {
			case x.Making:
				ui.Text(t.MakingWeek).Style(small, s.Margin(2, 0, 0, 0))
			case x.Span == "" && x.Partial && x.Day == x.Today:
				ui.Text(t.SoFar(words.Clock(x.Made))).Style(small, s.Margin(2, 0, 0, 0))
			}
		})
	})
}

// text is the report itself.
func (m *Model) text(all []desk.Handled, x dayView) {
	t := m.T.Daily
	if len(all) == 0 {
		return
	}
	i := max(0, slices.Index(splits, x.Split))
	kind := splits[i]
	if x.Of.Key != "" {
		kind = x.Of.Kind
	}
	ui.Column().Style(s.Gap(10), s.NoShrink(true)).Children(func() {
		ui.Row().Style(s.Padding(0, 4), s.Align(s.Center), s.Gap(10)).Children(func() {
			caption(t.Work).Style(s.Grow(1))
			if x.Of.Key == "" {
				at := ui.NewSignal(i)
				ui.Segmented(at, t.Splits[:]...).Label(t.Work).OnChange(func() { m.splitBy(splits[at.Peek()]) })
			}
		})
		ui.Column().Style(card).Children(func() {
			for j, b := range blocks(all, kind, t.Rest[max(0, slices.Index(splits, kind))], x.Names) {
				if j > 0 {
					line()
				}
				ui.Column().Style(s.Padding(16, 18), s.Gap(6)).Children(func() {
					if x.Of.Key == "" {
						m.blockHead(b, x)
					}
					for i, p := range b.parts {
						if p.topic != "" {
							ui.Text(p.topic).Style(strong, s.TextColor(accent), s.Margin(map[bool]float32{true: 0, false: 8}[i == 0], 0, 0, 0))
						}
						for n, k := range p.list {
							m.entry(n+1, k, x)
						}
					}
				})
			}
		})
	})
}

func (m *Model) blockHead(b block, x dayView) {
	name := func() {
		ui.Text(b.Name).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.LineHeight(1.4), s.MinWidth(0))
	}
	if b.Key == "" || x.Old {
		ui.Row().Style(s.Padding(2, 0)).Children(name)
		return
	}
	// Leads to the report that is only about it.
	label := m.T.Daily.ReportOf(b.Name)
	day := x.Day
	if x.Span != "" {
		day = ""
	}
	ui.ButtonBase().Label(label).Tooltip(label).OnClick(func() { m.dayOf(b.subject, day) }).Style(s.Gap(8), s.Align(s.Center), s.AlignSelf(s.Start), s.Padding(2, 6), s.Margin(0, -6), s.Radius(8), s.Hover(s.Background(quiet))).Children(func() {
		m.pictured(b.subject, 24)
		name()
		ui.Icon(icons.ChevronRight).Style(s.Width(14), s.Height(14), s.NoShrink(true), s.TextColor(s.Palette.TextMuted))
	})
}

// entry is one sentence with its number, and where it is from when pressed.
func (m *Model) entry(n int, k desk.Handled, x dayView) {
	id, text := x.Day+x.Span+k.ID, m.sentence(k)
	open := func() bool { return m.dayOpen.Get()[id] }
	ui.ButtonBase().Label(text).Expanded(open).OnClick(func() { m.unfold(id) }).Style(s.Gap(8), s.Padding(4, 8), s.Margin(0, -8), s.Radius(8), s.Align(s.Start), s.Justify(s.Start), s.Hover(s.Background(quiet))).Children(func() {
		ui.Text(itoa(n)+".").Style(normal, digits, s.MinWidth(20), s.NoShrink(true), s.TextColor(s.Palette.TextMuted))
		ui.Text(text).Style(normal, s.Grow(1), s.MinWidth(0))
		if after := m.left(k); after != "" {
			look := toneQuiet
			switch {
			case isDone(k):
				look = toneGood
			case k.Waits != "" && !k.Quiet:
				look = toneWait
			}
			pill(after, look)
		}
	})
	accordion(open, func() { m.origin(k) })
}

// splitBy is kept for the next time.
func (m *Model) splitBy(kind string) {
	m.day.Update(func(x dayView) dayView { x.Split = kind; return x })
	x := m.day.Peek()
	if x.Old {
		return
	}
	go func() {
		_, _ = m.svc.Daily(context.Background(), desk.DailyAsk{Day: x.Day, By: kind})
	}()
}

// turns is the day, and the ones before and after it that have something.
func (m *Model) turns(x dayView, day string) {
	var before, next string
	for d := range x.Days {
		if d < x.Day && d > before {
			before = d
		}
		if d > x.Day && (next == "" || d < next) {
			next = d
		}
	}
	ui.Row().Style(s.Align(s.Center), s.Gap(4), s.Margin(0, 0, 0, -7)).Children(func() {
		iconButton(icons.ChevronLeft, m.T.Daily.Before, func() { m.readDay(before) }).Disabled(before == "")
		ui.Text(day).Style(normal)
		iconButton(icons.ChevronRight, m.T.Daily.Next, func() { m.readDay(next) }).Disabled(next == "")
	})
}

// weekOf is seven days, up to today where the chosen one is among them.
func (m *Model) weekOf(x dayView) {
	today, day := dateOf(x.Today), dateOf(x.Day)
	last := today
	for last.AddDate(0, 0, -6).After(day) {
		last = last.AddDate(0, 0, -7)
	}
	first := last.AddDate(0, 0, -6)
	ui.Row().Style(s.Gap(4), s.Align(s.Center)).Children(func() {
		older := first.After(dateOf(x.First))
		if older || last.Before(today) {
			iconButton(icons.ChevronLeft, m.T.Daily.Earlier, func() { m.readDay(nearest(x, first.AddDate(0, 0, -1))) }).Disabled(!older)
		}
		// Compare only the seven visible dates, using the same counts as the tooltips.
		peak := 0
		for i := range 7 {
			peak = max(peak, x.Days[first.AddDate(0, 0, i).Format(time.DateOnly)])
		}
		for i := range 7 {
			at := first.AddDate(0, 0, i)
			m.cell(x, at, words.WeekdayOf(m.T.Locale, at), peak, i)
		}
		if last.Before(today) {
			iconButton(icons.ChevronRight, m.T.Daily.Later, func() { m.readDay(nearest(x, last.AddDate(0, 0, 7))) })
		}
	})
}

// weeks are three weeks of the calendar and the last seven days, the way the
// days are.
func (m *Model) weeks(x dayView) {
	t, today := m.T.Daily, dateOf(x.Today)
	now := today.AddDate(0, 0, -(int(today.Weekday()-t.First)+7)%7)
	last := now
	for !x.Recent && last.AddDate(0, 0, -14).After(dateOf(x.From)) {
		last = last.AddDate(0, 0, -21)
	}
	put := func(name string, from time.Time, on, can bool, do func()) {
		to := from.AddDate(0, 0, 6)
		if to.After(today) {
			to = today
		}
		span := words.ShortDate(m.T.Locale, from)
		if to.After(from) {
			span += "–" + words.ShortDate(m.T.Locale, to)
		}
		label := strings.TrimSpace(name + " " + span)
		b := ui.ButtonBase().Label(label).Tooltip(label).Disabled(!can).OnClick(do).
			Style(s.Grow(1), s.Basis(0), s.MinWidth(0), pressFeedback, s.Height(52), s.Radius(12), s.Direction(s.Vertical), s.Align(s.Center), s.Justify(s.Center), s.TextColor(s.Palette.Text))
		switch {
		case on:
			b.Style(s.Background(s.Hex("#3157d5")), s.TextColor(s.RGB(255, 255, 255)))
		case can:
			b.Style(s.Background(heat[0]), s.Hover(s.Background(heat[1])), s.FocusVisible(s.Background(heat[1])))
		default:
			b.Style(s.Opacity(.45), s.TextColor(s.Palette.TextMuted))
		}
		b.Children(func() {
			if name != "" {
				ui.Text(name).Style(s.FontSize(13), s.FontWeight(s.Medium), s.LineHeight(1.3), s.NoWrap(true))
			}
			ui.Text(span).Style(s.FontSize(11), s.LineHeight(1.3), s.NoWrap(true), s.Opacity(.75), digits)
		})
	}
	older := last.AddDate(0, 0, -14).After(dateOf(x.First))
	ui.Row().Style(s.Gap(4), s.Align(s.Center)).Children(func() {
		if older || last.Before(now) {
			iconButton(icons.ChevronLeft, t.Earlier, func() { m.readWeek(last.AddDate(0, 0, -21).Format(time.DateOnly)) }).Disabled(!older)
		}
		for i := 2; i >= 0; i-- {
			from := last.AddDate(0, 0, -7*i)
			day, name := from.Format(time.DateOnly), ""
			switch {
			case from.Equal(now):
				name = t.ThisWeek
			case from.Equal(now.AddDate(0, 0, -7)):
				name = t.LastWeek
			}
			put(name, from, !x.Recent && x.From == day, !from.AddDate(0, 0, 6).Before(dateOf(x.First)), func() { m.readWeek(day) })
		}
		if last.Before(now) {
			iconButton(icons.ChevronRight, t.Later, func() { m.readWeek(last.AddDate(0, 0, 21).Format(time.DateOnly)) })
			return
		}
		put(t.SevenDays, today.AddDate(0, 0, -6), x.Recent, true, func() { m.readWeek("") })
	})
}

func (m *Model) source(x dayView) {
	t := m.T.Daily
	ui.Row().Style(s.Gap(10), s.Padding(0, 4), s.Align(s.Center), s.NoShrink(true), s.Wrap(onPhone)).Children(func() {
		sent := ""
		if x.Sent > 0 && !x.Gone {
			sent = t.SentN(x.Sent) + t.Stop + m.T.Space
		}
		ui.Text(sent+t.About+m.T.Space+t.Since(words.DayOf(m.T.Locale, dateOf(x.First)))).Style(small, s.Grow(1), s.Basis(240), s.MinWidth(0))
		if len(textOf(x)) > 0 {
			button(t.Copy, icons.Copy, plain, func() {
				mygo.Clipboard.WriteText(m.asText(x))
				done := ui.Toast{Title: t.Copied}
				if n := len(only(textOf(x), guarded)); n > 0 {
					done.Description = t.Kept(n)
				}
				m.say(done)
			})
		}
	})
}

func guarded(k desk.Handled) bool { return k.Guarded }

// asText is the report to paste somewhere: what waits for the user, then the
// rest by project. Private life stays out of it, and so does what is about a
// hole in the security of something: it is meant for others to read.
func (m *Model) asText(x dayView) string {
	t, tag := m.T.Daily, m.T.Locale
	title := t.Title + " " + words.DayOf(tag, dateOf(x.Day))
	if x.Span != "" {
		title = words.ShortDate(tag, dateOf(x.From)) + "–" + words.ShortDate(tag, dateOf(x.To)) + " " + t.WeekTitle
	}
	out := []string{title}
	put := func(head string, list []desk.Handled) {
		if len(list) == 0 {
			return
		}
		out = append(out, "", head)
		for i, k := range list {
			text := itoa(i+1) + ". " + m.sentence(k)
			if after := m.left(k); after != "" && !waitsMe(k) {
				text += t.Comma + after
			}
			out = append(out, text)
		}
	}
	all := only(textOf(x), func(k desk.Handled) bool { return !k.Life && !guarded(k) })
	put(t.Mine, only(all, waitsMe))
	for _, b := range blocks(only(all, func(k desk.Handled) bool { return !waitsMe(k) }), "project", t.Rest[0], x.Names) {
		for _, p := range b.parts {
			put(dotted(b.Name, p.topic), p.list)
		}
	}
	return strings.Join(out, "\n")
}
