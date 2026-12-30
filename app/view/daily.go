package view

import (
	"cmp"
	"context"
	"fmt"
	"reflect"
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

// Kept is where a phone puts the reports that it looked at.
type Kept interface {
	Load(day string) (desk.Daily, bool) // empty for the last one
	Save(desk.Daily)
	Clear()
}

// dayView is a report and how it came.
type dayView struct {
	desk.Daily
	Of     subject
	Read   bool // one is there
	Failed bool // none could be read
	Old    bool // it is the phone's own
	Gone   bool // the phone has none of that day
}

// subject is what a report is only about: a project, a person or a group.
// Empty for the whole day.
type subject struct{ Kind, Key, Name string }

func sameDay(a, b dayView) bool { return reflect.DeepEqual(a, b) }

// Day has the daily report show that day when its page opens, or now.
func (m *Model) Day(day string) {
	was := m.day.Peek()
	m.day.Set(dayView{Daily: desk.Daily{Day: day, Today: was.Today, First: was.First, Days: was.Days}})
	m.readDay(day)
}

// dayOf shows the report that is only about one, of the last day with something
// where it does not say which.
func (m *Model) dayOf(of subject, day string) {
	m.day.Set(dayView{Of: of})
	m.readDay(day)
}

// readDay gets the report of a day, empty for the last one.
func (m *Model) readDay(day string) {
	if m.dayLook != nil {
		m.dayLook()
	}
	ctx, cancel := context.WithCancel(context.Background())
	m.dayLook = cancel
	of, kept := m.day.Peek().Of, m.Kept
	if m.Demo || of.Key != "" {
		kept = nil
	}
	if kept != nil && m.phase.Peek() == failed {
		m.fromKept(kept, day)
		return
	}
	go func() {
		got, err := m.svc.Daily(ctx, desk.DailyAsk{Day: day, Kind: of.Kind, Key: of.Key})
		if err == nil && got.Kind != of.Kind { // from a shikigami that cannot tell them apart
			err = desk.ErrGone
		}
		m.post(func() {
			switch {
			case ctx.Err() != nil:
			case err == nil:
				if kept != nil {
					kept.Save(got)
				}
				m.day.Set(dayView{Daily: got, Of: of, Read: true})
			case kept != nil:
				m.fromKept(kept, day)
			case !m.day.Peek().Read:
				m.day.Set(dayView{Of: of, Failed: true})
			}
		})
	}()
}

func (m *Model) fromKept(kept Kept, day string) {
	if got, ok := kept.Load(day); ok {
		m.day.Set(dayView{Daily: got, Read: true, Old: true})
		return
	}
	was := m.day.Peek()
	if !was.Read {
		var ok bool
		if was.Daily, ok = kept.Load(""); !ok {
			m.day.Set(dayView{Failed: true})
			return
		}
	}
	m.day.Set(dayView{Daily: desk.Daily{Day: day, Today: was.Today, First: was.First, Days: was.Days}, Read: true, Old: true, Gone: true})
}

func dateOf(day string) time.Time {
	t, _ := time.ParseInLocation(time.DateOnly, day, time.Local)
	return t
}

// daily is what was done for the user: today until now, and every day before.
func (m *Model) daily() {
	at := m.day.Peek().Day
	if x := m.day.Peek(); at == x.Today && at != time.Now().Add(-4*time.Hour).Format(time.DateOnly) {
		at = "" // it was today when it was looked at
	}
	m.readDay(at)
	ui.Watch(m.phase.Get, func(phase, phase) { m.readDay(m.day.Peek().Day) })
	ui.DynamicOn(m.yearOn.Get, func(year int) {
		if year != 0 {
			m.review(year)
			return
		}
		m.days()
	})
}

func (m *Model) days() {
	t := m.T.Daily
	column(t.Title, nil)
	sheet(func() {
		ui.DynamicOn(func() subject { return m.day.Get().Of }, func(of subject) {
			if of.Key == "" {
				m.problemLine()
				return
			}
			ui.Row().Style(s.Gap(12), s.Align(s.Center), s.NoShrink(true)).Children(func() {
				iconButton(icons.ChevronLeft, m.T.Tools.Back, func() { m.dayOf(subject{}, m.day.Peek().Day) })
				m.pictured(of, 40)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(of.Name).Style(s.FontSize(18), s.FontWeight(s.Semibold), oneLine)
					ui.Text(t.OnlyDays).Style(small)
				})
			})
		})
		ui.DynamicOn(func() int {
			switch x := m.day.Get(); {
			case x.Failed:
				return 1
			case !x.Read:
				return 2
			}
			return 0
		}, func(k int) {
			switch k {
			case 1:
				nothing(icons.BookOpen, t.Failed, "", func() {
					button(m.T.Net.TryAgain, icons.RefreshCw, plain, func() { m.readDay("") })
				})
			case 2:
				ui.Row().Label(m.T.Loading).Style(s.Justify(s.Center), s.Padding(80, 0)).Children(func() { ui.Spinner().Style(s.Width(20), s.Height(20)) })
			default:
				ui.DynamicOn(func() string { return fmt.Sprint(m.day.Get()) }, func(string) { m.report(ui.Untrack(m.day.Get)) })
			}
		})
	})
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
	all := itemsOf(x)
	m.top(x, all)
	if len(x.Matters)+len(x.Decided)+len(x.Open)+len(x.Steps) == 0 {
		title, sub := t.Quiet, ""
		switch {
		case x.Gone:
			title, sub = t.NotKept, t.NotKeptSub
		case x.Of.Key != "":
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
	m.onYou(only(all, waitsMe), x)
	if x.Of.Key == "" {
		m.split(only(all, func(k desk.Handled) bool { return !k.Life }), x)
	} else {
		m.entries(t.Open, only(all, func(k desk.Handled) bool { return k.State != "done" && !waitsMe(k) }), x)
		m.entries(t.Done, only(all, isDone), x)
	}
	m.also(x)
	m.source(x)
}

func isDone(k desk.Handled) bool  { return k.State == "done" }
func waitsMe(k desk.Handled) bool { return !isDone(k) && k.Waits == "me" }

func only(all []desk.Handled, is func(desk.Handled) bool) []desk.Handled {
	return slices.DeleteFunc(slices.Clone(all), func(k desk.Handled) bool { return !is(k) })
}

// itemsOf is everything of a day that was seen to or is open, what waits for
// the user first, and what nobody hears of any more after the rest that is open.
func itemsOf(x dayView) []desk.Handled {
	out := slices.Clone(x.Matters)
	for _, k := range x.Open {
		h := desk.Handled{ID: k.Key, Title: k.Text, State: k.State, Waits: k.Waits, From: k.Since, To: k.Since, Session: k.Session, SessionName: k.Name, Project: k.Project, Person: k.Person, Room: k.Room, Fate: k.Fate}
		if !strings.HasPrefix(k.Key, "b:") { // the others are answered where they were asked
			h.Key = ""
		}
		out = append(out, h)
	}
	rank := func(k desk.Handled) int {
		switch {
		case isDone(k):
			return 3
		case waitsMe(k):
			return 0
		case k.Quiet:
			return 2
		}
		return 1
	}
	slices.SortStableFunc(out, func(a, b desk.Handled) int { return rank(a) - rank(b) })
	return out
}

// onYou is what the user has to do something about, whatever it belongs to.
func (m *Model) onYou(all []desk.Handled, x dayView) {
	if len(all) == 0 {
		return
	}
	box := section(m.T.Daily.Mine, func() {
		for i, k := range all {
			if i > 0 {
				line()
			}
			ui.Row().Style(row).Children(func() {
				glyph(icons.Hand, toneAccent, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(k.Title).Style(strong)
					ui.Text(dotted(k.Project, cmp.Or(k.Name, k.SessionName), m.whenOf(k.From, x))).Style(small)
				})
				if label := m.T.OpenChat[k.App]; !m.afar() && k.Session != "" {
					button(m.T.OpenSession, nil, primary, func() { m.Do(desk.Action{Do: desk.Open, ID: k.Session, Name: k.SessionName}) })
				} else if !m.afar() && label != "" && k.Chat != "" {
					button(label, nil, primary, func() { m.Do(desk.Action{Do: desk.OpenChat, ID: k.Chat, App: k.App, Name: k.Name}) })
				}
				m.finish(k.State, k.Fate, k.Title)
			})
		}
	})
	m.arrive("mine", box)
}

// whenOf is the time, and the day where it was another.
func (m *Model) whenOf(at time.Time, x dayView) string {
	if at = at.Local(); at.Add(-4*time.Hour).Format(time.DateOnly) != x.Day {
		return words.DateOf(m.T.Locale, at)
	}
	return words.Clock(at)
}

// arrive scrolls to a part of the page if a number at the top was pressed.
func (m *Model) arrive(part string, to ui.Element) {
	ui.Watch(m.dayGo.Get, func(at, _ string) {
		if at == part {
			m.dayGo.Set("")
			to.ScrollIntoView(ui.ScrollIntoViewOptions{Align: s.Start})
		}
	})
}

var splits = []string{"project", "person", "group"}

// bunch is what belongs to one project, person or group.
type bunch struct {
	subject
	list                   []desk.Handled
	done, open, mine, sent int
}

func bunches(all []desk.Handled, kind string) (out []bunch, rest bunch) {
	at, chats := map[string]int{}, map[string]bool{}
	for _, k := range all {
		of := map[string]subject{"project": {kind, k.Project, k.Project}, "person": {kind, k.Person, k.Name}, "group": {kind, k.Room, cmp.Or(k.Where, k.Name)}}[kind]
		b := &rest
		if of.Key != "" {
			i, seen := at[of.Key]
			if !seen {
				i = len(out)
				at[of.Key], out = i, append(out, bunch{subject: of})
			}
			b = &out[i]
			b.Name = cmp.Or(b.Name, of.Name)
			chat := of.Key + " " + string(k.App) + " " + k.Chat
			if (kind == "group" || kind == "person" && k.Room == "") && !chats[chat] {
				chats[chat] = true
				b.sent += k.Sent
			}
		}
		b.list = append(b.list, k)
		switch {
		case isDone(k):
			b.done++
		case waitsMe(k):
			b.mine++
			fallthrough
		default:
			b.open++
		}
	}
	slices.SortStableFunc(out, func(a, b bunch) int {
		return cmp.Or(cmp.Compare(b.mine, a.mine), cmp.Compare(len(b.list), len(a.list)))
	})
	return out, rest
}

// said is the one line about it: what was finished last, or else what is open.
func (b bunch) said() desk.Handled {
	last := b.list[0]
	for _, k := range b.list {
		if isDone(k) && (!isDone(last) || k.To.After(last.To)) {
			last = k
		}
	}
	return last
}

// So many show before the rest is asked for.
const fewBunches, fewDone = 6, 8

// split is what was done, by project, person or group as the user likes it.
func (m *Model) split(all []desk.Handled, x dayView) {
	t := m.T.Daily
	if len(all) == 0 {
		return
	}
	i := max(0, slices.Index(splits, x.Split))
	list, rest := bunches(all, splits[i])
	box := ui.Column().Style(s.Gap(10), s.NoShrink(true))
	box.Children(func() {
		ui.Row().Style(s.Padding(0, 4), s.Align(s.Center), s.Gap(10)).Children(func() {
			caption(t.Work).Style(s.Grow(1))
			at := ui.NewSignal(i)
			ui.Segmented(at, t.Splits[:]...).Label(t.Work).OnChange(func() { m.splitBy(splits[at.Peek()]) })
		})
		ui.Column().Style(card).Children(func() {
			more := "more " + splits[i]
			ui.DynamicOn(func() bool { return m.dayOpen.Get()[more] }, func(every bool) {
				show := list
				if !every && len(list) > fewBunches+1 {
					show = list[:fewBunches]
				}
				for j, b := range show {
					if j > 0 {
						line()
					}
					m.bunch(b, x)
				}
				if n := len(list) - len(show); n > 0 {
					line()
					ui.ButtonBase().Label(t.More[i](n)).OnClick(func() { m.unfold(more) }).Style(row, s.Justify(s.Center), s.Hover(s.Background(quiet))).Children(func() {
						ui.Text(t.More[i](n)).Style(small)
					})
				}
			})
			if len(rest.list) > 0 {
				if len(list) > 0 {
					line()
				}
				rest.Name = t.Rest[i]
				m.bunch(rest, x)
			}
		})
	})
	m.arrive("work", box)
}

// splitBy is kept for the next time.
func (m *Model) splitBy(kind string) {
	m.day.Update(func(x dayView) dayView { x.Split = kind; return x })
	if m.day.Peek().Old {
		return
	}
	day := m.day.Peek().Day
	go func() { _, _ = m.svc.Daily(context.Background(), desk.DailyAsk{Day: day, By: kind}) }()
}

// pictured is the picture of a project, a person or a group.
func (m *Model) pictured(of subject, size float32) {
	switch {
	case of.Key == "":
		glyph(icons.Ellipsis, toneQuiet, size)
	case of.Kind == "person":
		m.portrait(of.Key, of.Name, false, size)
	case of.Kind == "group":
		m.portrait("chat:"+of.Key, of.Name, true, size)
	default:
		face(of.Name, true, size)
	}
}

func (m *Model) bunch(b bunch, x dayView) {
	t := m.T.Daily
	id := "of " + b.Kind + " " + b.Key + b.Name
	said, count := b.said(), t.Count(b.done, b.open)
	if b.sent > 0 {
		count = dotted(t.Replied(b.sent), count)
	}
	m.fold(id, b.Name, func() { m.pictured(b.subject, 32) }, func() string { return dotted(said.Title, said.Outcome) }, func() {
		if b.mine > 0 {
			pill(t.WaitsYou+" "+itoa(b.mine), toneAccent)
		}
	}, count, func() {
		for _, k := range b.list {
			m.entry(k, x)
		}
		if b.Key != "" && !x.Old {
			ui.Row().Style(s.Margin(6, 0, 0, 0)).Children(func() {
				button(t.ReportOf(b.Name), icons.BookOpen, plain, func() { m.dayOf(b.subject, x.Day) })
			})
		}
	})
}

// fold is a line that shows more once it is pressed. Tail comes before the
// count, which is under the line on a phone.
func (m *Model) fold(id, title string, picture func(), sub func() string, tail func(), count string, body func()) {
	open := func() bool { return m.dayOpen.Get()[id] }
	ui.ButtonBase().Label(title).Expanded(open).OnClick(func() { m.unfold(id) }).Style(row, s.Hover(s.Background(quiet))).Children(func() {
		picture()
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(title).Style(strong, oneLine)
			ui.Text(sub).Style(small, oneLine)
			if onPhone && count != "" {
				ui.Text(count).Style(small, oneLine)
			}
		})
		if tail != nil {
			tail()
		}
		if !onPhone && count != "" {
			ui.Text(count).Style(small, s.NoWrap(true), s.NoShrink(true), digits)
		}
		ui.DynamicOn(open, func(on bool) {
			icon := icons.ChevronRight
			if on {
				icon = icons.ChevronDown
			}
			ui.Icon(icon).Style(s.Width(14), s.Height(14), s.NoShrink(true), s.TextColor(s.Palette.TextMuted))
		})
	})
	ui.Show(open, func() {
		side := float32(60)
		if onPhone {
			side = 16
		}
		ui.Column().Style(s.Padding(0, 16, 12, side)).Children(body)
	})
}

func (m *Model) entry(k desk.Handled, x dayView) {
	ui.Row().Style(s.Align(s.Start), s.Gap(10)).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() { m.matter(k, x.Day) })
		m.finish(k.State, k.Fate, k.Title)
	})
}

// entries is a list with a title. Of a long one the first few show.
func (m *Model) entries(title string, all []desk.Handled, x dayView) {
	if len(all) == 0 {
		return
	}
	box := section(title, func() {
		ui.Column().Style(s.Padding(8, 16)).Children(func() {
			more := "all " + title
			ui.DynamicOn(func() bool { return m.dayOpen.Get()[more] }, func(every bool) {
				show := all
				if !every && len(all) > fewDone {
					show = all[:fewDone]
				}
				for _, k := range show {
					m.entry(k, x)
				}
				if len(show) < len(all) {
					ui.Row().Style(s.Margin(6, 0, 4, 0)).Children(func() {
						button(m.T.Daily.ShowAll(len(all)), nil, plain, func() { m.unfold(more) })
					})
				}
			})
		})
	})
	m.arrive(title, box)
}

// also is what the user decided, what sessions did without asking, and
// private life: a line for each.
func (m *Model) also(x dayView) {
	t := m.T.Daily
	life := only(itemsOf(x), func(k desk.Handled) bool { return k.Life })
	if x.Of.Key != "" { // there it is among the rest
		life = nil
	}
	if len(x.Decided)+len(x.Steps)+len(life) == 0 {
		return
	}
	section(t.Besides, func() {
		first := true
		put := func(title string, icon *ui.SVG, look tone, sub string, n int, body func()) {
			if n == 0 {
				return
			}
			if !first {
				line()
			}
			first = false
			m.fold("besides "+title, title, func() { glyph(icon, look, 32) }, func() string { return sub }, nil, t.N(n), body)
		}
		var sub string
		if len(x.Decided) > 0 {
			sub = x.Decided[0].Text
		}
		put(t.Decided, icons.Check, toneGood, sub, len(x.Decided), func() {
			for _, k := range x.Decided {
				m.decided(k)
			}
		})
		put(t.Steps, icons.SquareTerminal, toneAccent, t.StepsSub, len(x.Steps), func() {
			for _, k := range x.Steps {
				ui.Column().Style(s.Gap(2), s.Padding(6, 0)).Children(func() {
					ui.Text(k.Text).Style(normal).Selectable()
					ui.Text(dotted(words.Clock(k.At.Local()), cmp.Or(k.Name, t.Unnamed))).Style(small)
					ui.Text(m.T.Away.Undo + ": " + k.Undo).Style(small).Selectable()
				})
			}
		})
		put(t.Life, icons.House, toneQuiet, t.LifeSub, len(life), func() {
			for _, k := range life {
				m.entry(k, x)
			}
		})
	})
}

// top is the day at a glance, beside the calendar or under the week.
func (m *Model) top(x dayView, all []desk.Handled) {
	box := ui.Row().Style(card, s.Align(s.Stretch))
	size := box.Size()
	box.Children(func() {
		ui.DynamicOn(func() bool { return !onPhone && size.Get().Width >= 660 }, func(wide bool) {
			if wide {
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Padding(20, 22)).Children(func() { m.glance(x, all) })
				rule()
				ui.Column().Style(s.Width(252), s.NoShrink(true), s.Padding(14, 18, 16, 18)).Children(func() { m.calendar(x) })
				return
			}
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Column().Style(s.Padding(14, 14)).Children(func() { m.weekOf(x) })
				line()
				ui.Column().Style(s.Padding(18, 20)).Children(func() { m.glance(x, all) })
			})
		})
	})
}

func (m *Model) glance(x dayView, all []desk.Handled) {
	t, tag := m.T.Daily, m.T.Locale
	day := words.DayOf(tag, dateOf(x.Day))
	if x.Day == x.Today {
		day = t.Now + " · " + day
	}
	head := x.Headline
	if x.Of.Key == "" {
		ui.Text(day).Style(small)
	} else {
		m.turns(x, day)
		if len(all) > 0 {
			head = bunch{list: all}.said().Title
		}
	}
	if head == "" && len(x.Matters) > 0 {
		head = t.Did(len(x.Matters))
	}
	if head != "" {
		ui.Text(head).Style(s.FontSize(22), s.FontWeight(s.Semibold), s.LineHeight(1.4), s.Margin(4, 0, 0, 0)).Selectable()
	}
	if x.Partial && x.Day == x.Today {
		ui.Text(t.SoFar(words.Clock(x.Made))).Style(small, s.Margin(2, 0, 0, 0))
	}
	if x.Gone {
		return
	}
	type number struct {
		n    int
		unit string
		do   func()
	}
	done, mine, work := len(only(all, func(k desk.Handled) bool { return isDone(k) && (!k.Life || x.Of.Key != "") })), len(only(all, waitsMe)), func() { m.dayGo.Set("work") }
	numbers := []number{{x.Sent, t.NSent, func() {
		if x.Split != "person" {
			m.splitBy("person")
		}
		m.post(work) // the list is drawn anew
	}}, {done, t.NDone, work}, {mine, t.NMine, func() { m.dayGo.Set("mine") }}}
	if x.Of.Key != "" {
		numbers = []number{{done, t.NDone, func() { m.dayGo.Set(t.Done) }}, {len(all) - done, t.NOpen, func() {
			if mine > 0 {
				m.dayGo.Set("mine")
			} else {
				m.dayGo.Set(t.Open)
			}
		}}, {x.Sent, t.NSent, nil}}
	}
	ui.Row().Style(s.Gap(26), s.Margin(12, 0, 14, -8), s.Justify(s.Start), s.When(onPhone, s.Gap(0), s.Justify(s.SpaceBetween))).Children(func() {
		for _, k := range numbers {
			var b ui.Element
			if k.do != nil && k.n > 0 {
				b = ui.ButtonBase().Label(itoa(k.n) + " " + k.unit).OnClick(k.do).Style(s.Hover(s.Background(quiet)))
			} else {
				b = ui.Column()
			}
			b.Style(s.Direction(s.Vertical), s.Align(s.Start), s.MinWidth(0), s.Padding(2, 8), s.Radius(8)).Children(func() {
				ui.Text(itoa(k.n)).Style(s.FontSize(26), s.FontWeight(s.Semibold), s.LineHeight(1.2), s.LetterSpacing(-.2), digits)
				ui.Row().Style(s.Gap(2), s.Align(s.Center)).Children(func() {
					ui.Text(k.unit).Style(small)
					if k.do != nil && k.n > 0 {
						ui.Icon(icons.ChevronRight).Style(s.Width(12), s.Height(12), s.TextColor(s.Palette.TextMuted))
					}
				})
			})
		}
	})
	if !onPhone {
		ui.Spacer()
	}
	m.hours(x)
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
		ui.Text(day).Style(small)
		iconButton(icons.ChevronRight, m.T.Daily.Next, func() { m.readDay(next) }).Disabled(next == "")
	})
}

// hours is when an AI sent something, from the start of the day on.
func (m *Model) hours(x dayView) {
	if len(x.Hours) != 24 || x.Sent == 0 {
		return
	}
	t := m.T.Daily
	top := max(slices.Max(x.Hours), 1)
	soft := s.LightDark(s.RGBA(49, 87, 213, 0.24), s.RGBA(142, 166, 255, 0.30))
	ui.Row().Label(t.NSent).Style(s.Height(34), s.Align(s.End), s.Gap(3), s.NoShrink(true)).Children(func() {
		for i := range 24 {
			h := (i + 4) % 24
			n := x.Hours[h]
			bar := ui.Box().Tooltip(t.HourN(h, n)).Style(s.Grow(1), s.Basis(0), s.Radius(2), s.Height(3+31*float32(n)/float32(top)), s.Background(soft))
			switch n {
			case 0:
				bar.Style(s.Opacity(.45))
			case top:
				bar.Style(s.Background(accent))
			}
		}
	})
	ui.Row().Style(s.Justify(s.SpaceBetween), s.Margin(4, 0, 0, 0)).Children(func() {
		for _, h := range []int{4, 10, 16, 22, 4} {
			ui.Text(t.Hour(h)).Style(small, s.FontSize(10.5), digits)
		}
	})
}

var heat = []s.Color{
	s.LightDark(s.RGBA(49, 87, 213, 0.10), s.RGBA(142, 166, 255, 0.14)),
	s.LightDark(s.RGBA(49, 87, 213, 0.22), s.RGBA(142, 166, 255, 0.28)),
	s.LightDark(s.RGBA(49, 87, 213, 0.40), s.RGBA(142, 166, 255, 0.48)),
}

// cell is a day in the calendar: darker with more matters, full when it is the
// one that shows. Today has a ring, on a phone its name instead of the weekday.
func (m *Model) cell(x dayView, at time.Time, weekday string) {
	t := m.T.Daily
	day := at.Format(time.DateOnly)
	n, known := x.Days[day]
	on, today := day == x.Day, day == x.Today
	about := words.DayOf(m.T.Locale, at)
	if n > 0 {
		about += " · " + t.N(n)
	}
	high, round := float32(26), float32(7)
	if weekday != "" {
		high, round = 52, 12
	}
	b := ui.ButtonBase().Label(about).Tooltip(about).Disabled(!known && !today).OnClick(func() { m.readDay(day) }).
		Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Height(high), s.Radius(round), s.Direction(s.Vertical), s.Align(s.Center), s.Justify(s.Center), s.BorderWidth(1.5), s.BorderColor(s.Transparent), s.TextColor(s.Palette.Text))
	switch {
	case on:
		b.Style(s.Background(s.Hex("#3157d5")), s.TextColor(s.RGB(255, 255, 255)), s.FontWeight(s.Semibold))
	case known:
		b.Style(s.Background(heat[min(max(n-1, 0)/3, 2)]), s.Hover(s.BorderColor(hairline)))
	case !today:
		b.Style(s.Opacity(.45), s.TextColor(s.Palette.TextMuted))
	}
	if today && !on {
		b.Style(s.BorderColor(accent), s.TextColor(accent), s.FontWeight(s.Semibold))
	}
	b.Children(func() {
		if weekday == "" {
			ui.Text(itoa(at.Day())).Style(s.FontSize(11), digits)
			return
		}
		if today {
			weekday = t.Now
		}
		ui.Text(weekday).Style(s.FontSize(11), s.LineHeight(1.3), s.NoWrap(true), s.Opacity(.75))
		ui.Text(itoa(at.Day())).Style(s.FontSize(16), s.LineHeight(1.3), digits)
	})
}

// weekOf is seven days, up to today where the chosen one is among them.
func (m *Model) weekOf(x dayView) {
	today, day := dateOf(x.Today), dateOf(x.Day)
	last := today
	for last.AddDate(0, 0, -6).After(day) {
		last = last.AddDate(0, 0, -7)
	}
	turn := func(icon *ui.SVG, label string, to time.Time, can bool) {
		iconButton(icon, label, func() { m.readDay(nearest(x, to)) }).Disabled(!can)
	}
	first := last.AddDate(0, 0, -6)
	ui.Row().Style(s.Gap(4), s.Align(s.Center)).Children(func() {
		older := first.After(dateOf(x.First))
		if older || last.Before(today) {
			turn(icons.ChevronLeft, m.T.Daily.Earlier, first.AddDate(0, 0, -1), older)
		}
		for i := range 7 {
			at := first.AddDate(0, 0, i)
			m.cell(x, at, words.WeekdayOf(m.T.Locale, at))
		}
		if last.Before(today) {
			turn(icons.ChevronRight, m.T.Daily.Later, last.AddDate(0, 0, 7), true)
		}
	})
}

// nearest is the last day up to at that has something, or else the first one.
func nearest(x dayView, at time.Time) string {
	want, best, first := at.Format(time.DateOnly), "", x.Today
	for d := range x.Days {
		if d <= want && d > best {
			best = d
		}
		first = min(first, d)
	}
	if best == "" {
		return first
	}
	return best
}

func (m *Model) calendar(x dayView) {
	t, tag := m.T.Daily, m.T.Locale
	day := dateOf(x.Day)
	month := ui.NewSignal(time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.Local))
	turn := func(n int) func() {
		return func() { month.Update(func(at time.Time) time.Time { return at.AddDate(0, n, 0) }) }
	}
	ui.Row().Style(s.Align(s.Center), s.Margin(0, -6, 6, 4)).Children(func() {
		ui.Text(func() string { return words.MonthOf(tag, month.Get()) }).Style(strong, s.Grow(1), oneLine)
		iconButton(icons.ChevronLeft, t.Earlier, turn(-1)).Disabled(func() bool { return !month.Get().After(dateOf(x.First)) })
		iconButton(icons.ChevronRight, t.Later, turn(1)).Disabled(func() bool { return month.Get().AddDate(0, 1, 0).After(dateOf(x.Today)) })
	})
	ui.DynamicOn(month.Get, func(at time.Time) {
		ui.Column().Style(s.Gap(4)).Children(func() {
			start := at.AddDate(0, 0, -(int(at.Weekday()-t.First)+7)%7)
			ui.Row().Style(s.Gap(4)).Children(func() {
				for i := range 7 {
					ui.Text(words.WeekdayOf(tag, start.AddDate(0, 0, i))).Style(small, s.FontSize(10), s.Grow(1), s.Basis(0), s.TextAlign(s.Center))
				}
			})
			for d := start; d.Before(at.AddDate(0, 1, 0)); d = d.AddDate(0, 0, 7) {
				ui.Row().Style(s.Gap(4)).Children(func() {
					for i := range 7 {
						if k := d.AddDate(0, 0, i); k.Month() == at.Month() {
							m.cell(x, k, "")
						} else {
							ui.Box().Style(s.Grow(1), s.Basis(0), s.Height(26))
						}
					}
				})
			}
		})
	})
}

func (m *Model) unfold(id string) {
	m.dayOpen.Update(func(was map[string]bool) map[string]bool {
		next := map[string]bool{id: !was[id]}
		for key, v := range was {
			if key != id {
				next[key] = v
			}
		}
		return next
	})
}

// matter is one line, and where it is from when it is unfolded.
func (m *Model) matter(k desk.Handled, day string) {
	id := day + k.ID
	open := func() bool { return m.dayOpen.Get()[id] }
	ui.ButtonBase().Label(k.Title).Expanded(open).OnClick(func() { m.unfold(id) }).Style(s.Gap(9), s.Padding(6, 8), s.Margin(0, -8), s.Radius(8), s.Align(s.Start), s.Justify(s.Start), s.Hover(s.Background(quiet))).Children(func() {
		icon, ink := icons.Check, green
		if !isDone(k) {
			icon, ink = icons.Hourglass, amber
		}
		ui.Icon(icon).Style(s.Width(14), s.Height(14), s.Margin(3, 0, 0, 0), s.AlignSelf(s.Start), s.NoShrink(true), s.TextColor(ink))
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(k.Title).Style(normal)
			if k.Outcome != "" {
				ui.Text(k.Outcome).Style(small)
			}
			if after := m.endedOn(k.Fate); after != "" {
				ui.Text(after).Style(small, s.TextColor(green))
			}
		})
		if !isDone(k) {
			m.whom(k.Waits, k.Fate)
		}
		ui.DynamicOn(open, func(on bool) {
			icon := icons.ChevronRight
			if on {
				icon = icons.ChevronDown
			}
			ui.Icon(icon).Style(s.Width(14), s.Height(14), s.Margin(3, 0, 0, 0), s.AlignSelf(s.Start), s.NoShrink(true), s.TextColor(s.Palette.TextMuted))
		})
	})
	ui.Show(open, func() { m.origin(k) })
}

func (m *Model) origin(k desk.Handled) {
	t := m.T.Daily
	where := ""
	if k.App != "" {
		where = m.T.Net.Apps[string(k.App)]
	}
	when := words.Clock(k.From)
	if to := words.Clock(k.To); to != when {
		when = t.Between(when, to)
	}
	about := []string{dotted(where, k.Where, strings.Join(k.Others, " "), when)}
	by := ""
	if k.SessionName != "" {
		by = t.By(k.SessionName)
	}
	sent := ""
	if k.Sent > 0 {
		sent = t.SentN(k.Sent)
	}
	if x := dotted(by, sent); x != "" {
		about = append(about, x)
	}
	switch by := t.EndedBy[k.EndedBy]; {
	case !k.Ended.IsZero() && by != nil:
		about = append(about, t.Basis(dotted(by(k.EndedFrom), k.EndedWhy)))
	case k.Quiet:
		waits := ""
		if k.Waits != "" {
			waits = t.Waits(k.Waits)
		}
		about = append(about, dotted(waits, t.LastHeard(words.DateOf(m.T.Locale, k.Last.Local()))))
	}
	ui.Row().Style(s.Margin(2, 0, 8, 0), s.Padding(10, 12), s.Gap(8), s.Radius(9), s.Background(quiet), s.Align(s.Center), s.Wrap(true)).Children(func() {
		ui.Text(strings.Join(about, "\n")).Style(small, s.LineHeight(1.65), s.Grow(1), s.Basis(180), s.MinWidth(0)).Selectable()
		if mine := k.Key != "" && !m.day.Peek().Old; mine && k.State != "done" {
			button(t.Finish, icons.Check, plain, func() { m.Do(desk.Action{Do: desk.MarkDone, ID: k.Key, Name: k.Title}) }).Disabled(m.locked)
		} else if mine && !k.Ended.IsZero() {
			button(t.NotYet, icons.RotateCcw, plain, func() { m.Do(desk.Action{Do: desk.MarkOpen, ID: k.Key, Name: k.Title}) }).Disabled(m.locked)
		}
		if m.afar() {
			return
		}
		if label := m.T.OpenChat[k.App]; label != "" && k.Chat != "" {
			button(label, icons.ExternalLink, plain, func() { m.Do(desk.Action{Do: desk.OpenChat, ID: k.Chat, App: k.App, Name: k.Name}) })
		}
		if k.Session != "" {
			button(m.T.OpenSession, icons.SquareTerminal, plain, func() { m.Do(desk.Action{Do: desk.Open, ID: k.Session, Name: k.SessionName}) })
		}
	})
}

// endedOn says when something was over that was not at the end of its day.
func (m *Model) endedOn(k desk.Fate) string {
	t := m.T.Daily
	if k.Ended.IsZero() {
		return ""
	}
	day := words.DateOf(m.T.Locale, dateOf(k.EndedDay))
	if k.EndedBy == "answer" {
		return t.Answered(day)
	}
	return t.EndedOn(day)
}

// whom says how something stands that is not over.
func (m *Model) whom(who string, k desk.Fate) {
	t := m.T.Daily
	switch {
	case who == "me":
		pill(t.WaitsYou, toneAccent)
	case k.Quiet:
		pill(t.NoNews, toneQuiet)
	case who == "":
		pill(t.Going, toneQuiet)
	default:
		pill(t.Waits(who), toneWait).Style(s.MaxWidth(200))
	}
}

// finish is the button that says that it is over.
func (m *Model) finish(state string, k desk.Fate, name string) {
	if state == "done" || k.Key == "" || m.day.Peek().Old {
		return
	}
	label := m.T.Daily.Finish
	b := iconButton(icons.Check, label+" "+name, func() { m.Do(desk.Action{Do: desk.MarkDone, ID: k.Key, Name: name}) }).Tooltip(label).Disabled(m.locked)
	if onPhone {
		b.Style(s.Width(40), s.Height(40))
	}
}

func (m *Model) decided(k desk.Decided) {
	t := m.T.Daily
	icon, look, said := icons.Check, toneGood, t.Yes
	switch k.How {
	case "no":
		icon, look, said = icons.X, toneQuiet, t.No
	case "words":
		icon, look, said = icons.MessageCircle, toneAccent, t.Said(k.Words)
	}
	ui.Row().Style(s.Gap(12), s.Padding(6, 0)).Children(func() {
		glyph(icon, look, 24)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(k.Text).Style(normal)
			ui.Text(dotted(said, words.Clock(k.At), k.Name)).Style(small)
		})
	})
}

func (m *Model) source(x dayView) {
	t := m.T.Daily
	ui.Row().Style(s.Gap(10), s.Padding(0, 4), s.Align(s.Center), s.NoShrink(true), s.Wrap(onPhone)).Children(func() {
		ui.Text(t.About+m.T.Space+t.Since(words.DayOf(m.T.Locale, dateOf(x.First)))).Style(small, s.Grow(1), s.Basis(240), s.MinWidth(0))
		if len(x.Matters)+len(x.Decided) > 0 {
			button(t.Copy, icons.Copy, plain, func() {
				mygo.Clipboard.WriteText(m.asText(x.Daily))
				m.say(ui.Toast{Title: t.Copied})
			})
		}
	})
}

// asText is the report to paste somewhere. Private life stays out of it.
func (m *Model) asText(x desk.Daily) string {
	t := m.T.Daily
	out := []string{t.Title + " " + words.DayOf(m.T.Locale, dateOf(x.Day))}
	put := func(title string, lines []string) {
		if len(lines) > 0 {
			out = append(out, "", title)
			out = append(out, lines...)
		}
	}
	var done, open, own, said []string
	for _, k := range x.Matters {
		if k.Life {
			continue
		}
		text := "- "
		if k.Name != "" {
			text += k.Name + " · "
		}
		text += k.Title
		if k.Outcome != "" {
			text += " · " + k.Outcome
		}
		if after := m.endedOn(k.Fate); after != "" {
			text += " · " + after
		} else if k.State != "done" && k.Quiet {
			text += " · " + t.NoNews
		}
		switch {
		case k.State != "done" && k.Name != "":
			open = append(open, text)
		case k.Name == "":
			own = append(own, text)
		default:
			done = append(done, text)
		}
	}
	for _, k := range x.Decided {
		how := map[string]string{"yes": t.Yes, "no": t.No}[k.How]
		if k.How == "words" {
			how = t.Said(k.Words)
		}
		said = append(said, "- "+k.Text+" · "+how)
	}
	put(t.Done, done)
	put(t.Open, open)
	put(t.Decided, said)
	put(t.Own, own)
	return strings.Join(out, "\n")
}
