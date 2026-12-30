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
	Read   bool // one is there
	Failed bool // none could be read
	Old    bool // it is the phone's own
	Gone   bool // the phone has none of that day
}

func sameDay(a, b dayView) bool { return reflect.DeepEqual(a, b) }

// Day has the daily report show that day when its page opens, or now.
func (m *Model) Day(day string) {
	was := m.day.Peek()
	m.day.Set(dayView{Daily: desk.Daily{Day: day, Today: was.Today, First: was.First, Days: was.Days}})
	m.readDay(day)
}

// readDay gets the report of a day, empty for the last one.
func (m *Model) readDay(day string) {
	if m.dayLook != nil {
		m.dayLook()
	}
	ctx, cancel := context.WithCancel(context.Background())
	m.dayLook = cancel
	kept := m.Kept
	if m.Demo {
		kept = nil
	}
	if kept != nil && m.phase.Peek() == failed {
		m.fromKept(kept, day)
		return
	}
	go func() {
		got, err := m.svc.Daily(ctx, day)
		m.post(func() {
			switch {
			case ctx.Err() != nil:
			case err == nil:
				if kept != nil {
					kept.Save(got)
				}
				m.day.Set(dayView{Daily: got, Read: true})
			case kept != nil:
				m.fromKept(kept, day)
			case !m.day.Peek().Read:
				m.day.Set(dayView{Failed: true})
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
	m.readDay(m.day.Peek().Day)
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
		m.problemLine()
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
	if x.Year != 0 && !x.Old {
		m.lookBack(x)
	}
	m.top(x)
	if len(x.Matters)+len(x.Decided)+len(x.Open)+len(x.Steps) == 0 {
		title, sub := t.Quiet, ""
		switch {
		case x.Gone:
			title, sub = t.NotKept, t.NotKeptSub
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
	of := func(is func(desk.Handled) bool) (out []desk.Handled) {
		for _, k := range x.Matters {
			if is(k) {
				out = append(out, k)
			}
		}
		return out
	}
	done := func(k desk.Handled) bool { return k.State == "done" }
	m.byWhom(t.Done, of(func(k desk.Handled) bool { return done(k) && !k.Life && k.Name != "" }), x)
	m.unfinished(of(func(k desk.Handled) bool { return !done(k) && !k.Life && k.Name != "" }), x)
	m.sinceDone(x)
	if len(x.Decided) > 0 {
		section(t.Decided, func() {
			for i, k := range x.Decided {
				if i > 0 {
					line()
				}
				m.decided(k)
			}
		})
	}
	if own := of(func(k desk.Handled) bool { return !k.Life && k.Name == "" }); len(own) > 0 {
		section(t.Own, func() {
			for i, k := range own {
				if i > 0 {
					line()
				}
				ui.Row().Style(row, s.Align(s.Start), s.Padding(8, 16)).Children(func() {
					glyph(icons.SquareTerminal, toneAccent, 32)
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						var tail func()
						if k.State != "done" {
							tail = func() { m.whom(k.Waits, k.Fate) }
						}
						m.matter(k, x.Day, tail)
					})
					m.finish(k.State, k.Fate, k.Title)
				})
			}
		})
	}
	m.alone(x)
	m.byWhom(t.Life, of(func(k desk.Handled) bool { return k.Life }), x)
	m.source(x)
}

// alone is what sessions did without asking: a line for each session, and what
// it did with how to undo it once that is unfolded.
func (m *Model) alone(x dayView) {
	t := m.T.Daily
	if len(x.Steps) == 0 {
		return
	}
	var names []string
	of := map[string][]desk.Alone{}
	for _, k := range x.Steps {
		name := cmp.Or(k.Name, t.Unnamed)
		if of[name] == nil {
			names = append(names, name)
		}
		of[name] = append(of[name], k)
	}
	section(t.Steps, func() {
		for i, name := range names {
			if i > 0 {
				line()
			}
			id, list := "steps "+x.Day+" "+name, of[name]
			open := func() bool { return m.dayOpen.Get()[id] }
			ui.ButtonBase().Label(name).Expanded(open).OnClick(func() { m.unfold(id) }).Style(row, s.Hover(s.Background(quiet))).Children(func() {
				glyph(icons.SquareTerminal, toneAccent, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(name).Style(strong, oneLine)
					ui.Text(t.StepsN(len(list))).Style(small, oneLine)
				})
				ui.DynamicOn(open, func(on bool) {
					icon := icons.ChevronRight
					if on {
						icon = icons.ChevronDown
					}
					ui.Icon(icon).Style(s.Width(14), s.Height(14), s.NoShrink(true), s.TextColor(s.Palette.TextMuted))
				})
			})
			ui.Show(open, func() {
				ui.Column().Style(s.Gap(10), s.Padding(2, 16, 14, 60)).Children(func() {
					for _, k := range list {
						ui.Column().Style(s.Gap(2)).Children(func() {
							ui.Text(dotted(words.Clock(k.At.Local()), k.Text)).Style(normal).Selectable()
							ui.Text(m.T.Away.Undo + ": " + k.Undo).Style(small).Selectable()
						})
					}
				})
			})
		}
	})
}

// top is the day at a glance, beside the calendar or under the week.
func (m *Model) top(x dayView) {
	box := ui.Row().Style(card, s.Align(s.Stretch))
	size := box.Size()
	box.Children(func() {
		ui.DynamicOn(func() bool { return !onPhone && size.Get().Width >= 660 }, func(wide bool) {
			if wide {
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Padding(20, 22)).Children(func() { m.glance(x) })
				rule()
				ui.Column().Style(s.Width(252), s.NoShrink(true), s.Padding(14, 18, 16, 18)).Children(func() { m.calendar(x) })
				return
			}
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Column().Style(s.Padding(14, 14)).Children(func() { m.weekOf(x) })
				line()
				ui.Column().Style(s.Padding(18, 20)).Children(func() { m.glance(x) })
			})
		})
	})
}

func (m *Model) glance(x dayView) {
	t, tag := m.T.Daily, m.T.Locale
	day := words.DayOf(tag, dateOf(x.Day))
	if x.Day == x.Today {
		day = t.Now + " · " + day
	}
	ui.Text(day).Style(small)
	head := x.Headline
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
	ui.Row().Style(s.Gap(30), s.Margin(14, 0, 16, 0), s.Justify(s.Start), s.When(onPhone, s.Gap(8), s.Justify(s.SpaceBetween))).Children(func() {
		for _, k := range []struct {
			n    int
			unit string
		}{{len(x.Matters), t.Matters}, {x.People, t.People}, {x.Sent, t.Sent}, {len(x.Decided), t.Settled}} {
			ui.Column().Style(s.MinWidth(0)).Children(func() {
				ui.Text(itoa(k.n)).Style(s.FontSize(26), s.FontWeight(s.Semibold), s.LineHeight(1.2), s.LetterSpacing(-.2), digits)
				ui.Text(k.unit).Style(small)
			})
		}
	})
	if !onPhone {
		ui.Spacer()
	}
	m.hours(x)
}

// hours is when an AI sent something, from the start of the day on.
func (m *Model) hours(x dayView) {
	if len(x.Hours) != 24 || x.Sent == 0 {
		return
	}
	t := m.T.Daily
	top := max(slices.Max(x.Hours), 1)
	soft := s.LightDark(s.RGBA(49, 87, 213, 0.24), s.RGBA(142, 166, 255, 0.30))
	ui.Row().Label(t.Sent).Style(s.Height(34), s.Align(s.End), s.Gap(3), s.NoShrink(true)).Children(func() {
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

// byWhom is a list of matters under those they were with.
func (m *Model) byWhom(title string, all []desk.Handled, x dayView) {
	if len(all) == 0 {
		return
	}
	var order []string
	by := map[string][]desk.Handled{}
	for _, k := range all {
		key := k.Who
		if key == "" {
			key = fmt.Sprint(k.Group, k.Name)
		}
		if by[key] == nil {
			order = append(order, key)
		}
		by[key] = append(by[key], k)
	}
	section(title, func() {
		for i, key := range order {
			if i > 0 {
				line()
			}
			list := by[key]
			k := list[0]
			ui.Row().Style(s.Padding(14, 16, 8, 16), s.Gap(12), s.Align(s.Start)).Children(func() {
				m.whose(k)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Row().Style(s.Gap(6), s.Align(s.Baseline)).Children(func() {
						ui.Text(k.Name).Style(strong, oneLine)
						n := m.T.Daily.N(len(list))
						if k.Life && k.App != "" {
							n = dotted(m.T.Net.Apps[string(k.App)], n)
						}
						ui.Text(n).Style(small, s.NoWrap(true), s.NoShrink(true))
					})
					for _, k := range list {
						if k.State == "done" {
							m.matter(k, x.Day, nil)
							continue
						}
						ui.Row().Style(s.Align(s.Start), s.Gap(10)).Children(func() {
							ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() { m.matter(k, x.Day, func() { m.whom(k.Waits, k.Fate) }) })
							m.finish(k.State, k.Fate, k.Title)
						})
					}
				})
			})
		}
	})
}

func (m *Model) whose(k desk.Handled) {
	if k.Who == "" && k.Chat == "" {
		face(k.Name, k.Group, 32)
		return
	}
	m.addressee(k.Who, k.Chat, k.Name, 32)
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
// Tail comes before the arrow.
func (m *Model) matter(k desk.Handled, day string, tail func()) {
	id := day + k.ID
	open := func() bool { return m.dayOpen.Get()[id] }
	ui.ButtonBase().Label(k.Title).Expanded(open).OnClick(func() { m.unfold(id) }).Style(s.Gap(9), s.Padding(6, 8), s.Margin(0, -8), s.Radius(8), s.Align(s.Start), s.Justify(s.Start), s.Hover(s.Background(quiet))).Children(func() {
		if k.State == "done" || k.Name != "" && tail == nil {
			icon, ink := icons.Check, green
			if k.State != "done" {
				icon, ink = icons.Hourglass, amber
			}
			ui.Icon(icon).Style(s.Width(14), s.Height(14), s.Margin(3, 0, 0, 0), s.AlignSelf(s.Start), s.NoShrink(true), s.TextColor(ink))
		}
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(k.Title).Style(normal)
			if k.Outcome != "" {
				ui.Text(k.Outcome).Style(small)
			}
			if after := m.endedOn(k.Fate); after != "" {
				ui.Text(after).Style(small, s.TextColor(green))
			}
		})
		if tail != nil {
			tail()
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
		if onPhone {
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

func (m *Model) unfinished(all []desk.Handled, x dayView) {
	t := m.T.Daily
	open := slices.DeleteFunc(slices.Clone(x.Open), func(k desk.Unfinished) bool { return k.State == "done" })
	if len(all)+len(open) == 0 {
		return
	}
	// What nobody hears of any more comes last.
	slices.SortStableFunc(all, func(a, b desk.Handled) int {
		switch {
		case a.Quiet == b.Quiet:
			return 0
		case a.Quiet:
			return 1
		}
		return -1
	})
	section(t.Open, func() {
		for i, k := range all {
			if i > 0 {
				line()
			}
			ui.Row().Style(row, s.Align(s.Start), s.Padding(8, 16)).Children(func() {
				m.whose(k)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					m.matter(k, x.Day, func() { m.whom(k.Waits, k.Fate) })
				})
				m.finish(k.State, k.Fate, k.Title)
			})
		}
		for i, k := range open {
			if i+len(all) > 0 {
				line()
			}
			ui.Row().Style(row).Children(func() {
				glyph(icons.Hourglass, toneWait, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(k.Text).Style(normal)
					if k.Name != "" {
						ui.Text(k.Name).Style(small, oneLine)
					}
				})
				m.whom(k.Waits, k.Fate)
				// The others are answered where they were asked.
				if strings.HasPrefix(k.Key, "b:") {
					m.finish(k.State, k.Fate, k.Text)
				}
			})
		}
	})
}

// sinceDone are the items beside the matters that are over by now.
func (m *Model) sinceDone(x dayView) {
	over := slices.DeleteFunc(slices.Clone(x.Open), func(k desk.Unfinished) bool { return k.State != "done" })
	if len(over) == 0 {
		return
	}
	section(m.T.Daily.Closed, func() {
		for i, k := range over {
			if i > 0 {
				line()
			}
			ui.Row().Style(row).Children(func() {
				glyph(icons.Check, toneGood, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(k.Text).Style(normal)
					ui.Text(dotted(m.endedOn(k.Fate), k.Name)).Style(small, oneLine)
				})
				if strings.HasPrefix(k.Key, "b:") && !x.Old {
					button(m.T.Daily.NotYet, nil, plain, func() { m.Do(desk.Action{Do: desk.MarkOpen, ID: k.Key, Name: k.Text}) }).Disabled(m.locked)
				}
			})
		}
	})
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
	ui.Row().Style(row).Children(func() {
		glyph(icon, look, 32)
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
