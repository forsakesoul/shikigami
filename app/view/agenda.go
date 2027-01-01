package view

import (
	"context"
	"fmt"
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// calendar is what the page of dates shows: seven days or one, with this day in
// them, and the colleague beside the week.
type calendar struct {
	At   time.Time // zero for today
	Day  bool
	With desk.Named
	Got  desk.Agenda
	// Of is what Got was asked for, so that days do not show what is not theirs.
	Of time.Time
}

const (
	hourHigh = float32(48)
	gutter   = float32(50)
	// abreast is how many stand beside each other in a day of the week; there is
	// no room for more, only for a button as wide as moreWide.
	abreast  = 2
	moreWide = float32(24)
)

type kind int

const (
	mine   kind = iota // in the user's calendar
	agreed             // found in messages
	toAsk
	toNod // waits for the user
	settledAsk
)

// piece is something at an hour. from and to are hours of its day.
type piece struct {
	day        int
	from, to   float32
	clock      float32 // when it begins; one just before midnight is drawn a little earlier
	kind       kind
	title, sub string
	event      desk.Event
	plan       desk.Agreed
	follow     desk.Follow
	// again: one of the later times of a repeating question.
	again bool
	// lane is its place among those at the same time, of so many. rest are those
	// for which there is no room, and squeezed the ones beside that.
	lane, of int
	squeezed bool
	rest     []piece
}

// band is something of whole days.
type band struct {
	from, to, row int
	title         string
	look          tone
	plan          *desk.Agreed
}

// span is the first day that shows and how many.
func (m *Model) span() (time.Time, int) {
	c := m.agenda.Get()
	at := c.At
	if at.IsZero() {
		at = m.now.Get()
	}
	at = midnightOf(at)
	if c.Day {
		return at, 1
	}
	return at.AddDate(0, 0, -int(at.Weekday()+6)%7), 7
}

// daysNow is the same for a click.
func (m *Model) daysNow() (first time.Time, n int) {
	ui.Untrack(func() bool { first, n = m.span(); return true })
	return first, n
}

// elsewhere tells that a question has no place in the days that show.
func (m *Model) elsewhere(f desk.Follow) bool {
	first, n := m.span()
	at := askedAt(f)
	return f.State != "done" && (at.Before(first) || !at.Before(first.AddDate(0, 0, n))) && !slices.ContainsFunc(m.got().Ahead, func(a desk.Again) bool { return a.ID == f.ID })
}

func (m *Model) turnTo(fn func(*calendar)) {
	m.agenda.Update(func(c calendar) calendar { fn(&c); return c })
	m.readAgenda(nil)
}

// readAgenda asks for the days that show. keep is whom to show beside the
// user's day from now on, nil to leave that.
func (m *Model) readAgenda(keep []string) {
	first, n := m.daysNow()
	c := m.agenda.Peek()
	ask := desk.AgendaAsk{From: first, Days: n, Keep: keep}
	if m.narrow() { // colleagues are for the page of dates
	} else if c.Day {
		ask.With = []string{"*"}
	} else if c.With.ID != "" {
		ask.With = []string{c.With.ID}
	}
	m.agendaAsk++
	turn := m.agendaAsk
	mac := m.MacEvents != nil && m.MacShown.Peek() && m.MacAccess.Peek() == "granted"
	go func() {
		got, err := m.svc.Agenda(context.Background(), ask)
		if err == nil && mac {
			got = m.withMac(got, first, n)
		}
		m.post(func() {
			switch {
			case err != nil && keep != nil:
				m.fail(err)
			case err != nil && m.narrow() && turn == m.agendaAsk: // nothing there is no sign of a free day
				m.agenda.Update(func(c calendar) calendar { c.Got, c.Of = desk.Agenda{Why: "failed"}, first; return c })
			case err == nil && turn == m.agendaAsk: // else the user went on meanwhile
				m.agenda.Update(func(c calendar) calendar { c.Got, c.Of = got, first; return c })
			}
		})
	}()
}

// got is what is known of the days that show.
func (m *Model) got() desk.Agenda {
	first, _ := m.span()
	if c := m.agenda.Get(); c.Of.Equal(first) {
		return c.Got
	}
	c := m.agenda.Get().Got
	return desk.Agenda{Lark: c.Lark, Colleagues: c.Colleagues, Circle: c.Circle, Unread: c.Unread}
}

// allFollows are the questions of these days, without what changes by itself.
func (m *Model) allFollows(x desk.Agenda) (out []piece) {
	seen := map[string]desk.Follow{}
	add := func(f desk.Follow) {
		if _, twice := seen[f.ID]; twice {
			return
		}
		seen[f.ID] = f
		out = append(out, pieceFor(f))
	}
	for _, f := range m.snap.Get().Follow {
		add(f)
	}
	for _, f := range x.Before {
		add(f)
	}
	for _, a := range x.Ahead {
		if f, ok := seen[a.ID]; ok && f.State != "done" {
			f.Due, f.Asked, f.Before = a.At, time.Time{}, time.Time{}
			p := piece{follow: f, kind: toAsk, again: true}
			if f.State != "set" { // that is how the one before it stands
				p.follow.State = "set"
			}
			if f.Halted {
				p.kind = toNod
			}
			out = append(out, p)
		}
	}
	return out
}

// pieceFor is a question as one of a day.
func pieceFor(f desk.Follow) piece {
	p := piece{follow: f, kind: toAsk}
	switch {
	case f.State == "done":
		p.kind = settledAsk
	case f.State == "ask" || f.Halted:
		p.kind = toNod
	}
	return p
}

// askedAt is where a question stands: when it went out, or else when it will.
func askedAt(f desk.Follow) time.Time {
	if !f.Asked.IsZero() && (f.State == "done" || f.State == "waiting") {
		return f.Asked.Local()
	}
	return f.Due.Local()
}

// laid puts everything of these days in its place.
func (m *Model) laid(first time.Time, n int, x desk.Agenda) (timed []piece, whole []band) {
	t, narrow := m.T.Agenda, n > 1
	put := func(p piece, from, to time.Time) {
		for i := range n {
			start := first.AddDate(0, 0, i)
			end := first.AddDate(0, 0, i+1)
			if !to.After(start) || !from.Before(end) {
				continue
			}
			p.day, p.from, p.to = i, 0, 24
			if from.After(start) {
				p.from = hourOf(from)
			}
			if to.Before(end) {
				p.to = hourOf(to)
			}
			p.clock = p.from
			// Less than half an hour has no room for a word.
			p.to = max(p.to, p.from+.5)
			if p.to > 24 {
				p.from, p.to = 23.5, 24
			}
			timed = append(timed, p)
		}
	}
	// What has a time and no end is drawn an hour long, but not into the next day.
	point := func(p piece, at time.Time) {
		to := at.Add(time.Hour)
		if next := midnightOf(at).AddDate(0, 0, 1); to.After(next) {
			to = next
		}
		put(p, at, to)
	}
	lay := func(b band, day, last string) {
		if last == "" {
			last = day
		}
		b.from, b.to = max(0, daysTo(first, dayOf(day))), min(n-1, daysTo(first, dayOf(last)))
		if b.from <= b.to {
			whole = append(whole, b)
		}
	}
	for _, e := range x.Events {
		title := e.Title
		if title == "" {
			title = t.Untitled
		}
		if e.Day != "" {
			lay(band{title: title, look: toneAccent}, e.Day, e.Last)
			continue
		}
		by := ""
		if e.By != "" {
			by = t.By(e.By)
		}
		p := piece{kind: mine, title: title, event: e, sub: dotted(e.Where, by)}
		if !narrow {
			p.sub = dotted(e.From.Local().Format("15:04")+" – "+e.To.Local().Format("15:04"), by, e.Where)
		}
		put(p, e.From.Local(), e.To.Local())
	}
	leaves := x.Leaves
	if x.Leaves == nil { // an older service
		for _, l := range m.snap.Get().Absent {
			leaves = append(leaves, desk.Gone{Named: desk.Named{ID: l.ID, Name: l.Name}, Day: l.From, Last: l.To})
		}
	}
	if a := m.snap.Get().Away; a != nil && a.On && a.From != "" {
		lay(band{title: m.T.Leaves.Mine, look: toneWait}, a.From, a.To)
	}
	for _, l := range leaves {
		lay(band{title: t.Away(l.Name), look: toneWait}, l.Day, l.Last)
	}
	if net := m.snap.Get().Net; net != nil && !m.narrow() { // the demo on a phone has them, a real one does not
		for _, k := range net.People {
			for _, o := range k.Own {
				month, date := monthDay(o.Text)
				if o.What != "birthday" || !o.Sure || month == 0 {
					continue
				}
				for i := range n {
					if d := first.AddDate(0, 0, i); int(d.Month()) == month && d.Day() == date {
						on := d.Format(time.DateOnly)
						lay(band{title: m.T.Recall.Birthday(k.Name), look: toneAccent}, on, on)
					}
				}
			}
		}
	}
	plans := x.Plans
	if x.Plans == nil {
		for _, p := range m.dates().Made {
			plans = append(plans, desk.Agreed{Plan: p})
		}
	}
	for _, p := range plans {
		switch {
		case p.Leave && slices.ContainsFunc(leaves, func(l desk.Gone) bool { return l.Name == p.Who }):
		case p.Day != "":
			look := toneAccent
			if p.Leave {
				look = toneWait
			}
			lay(band{title: p.Title, look: look, plan: &p}, p.Day, p.When.To)
		case !p.At.IsZero():
			at := p.At.Local()
			sub := p.Who
			if !narrow {
				sub = dotted(at.Format("15:04"), p.Who)
			}
			point(piece{kind: agreed, title: p.Title, sub: sub, plan: p}, at)
		}
	}
	for _, p := range m.allFollows(x) {
		f := p.follow
		p.title, p.sub = t.Ask(f.Name), f.What
		switch {
		case p.kind == settledAsk:
			p.title, p.sub = t.Asked(f.Name), dotted(f.Result, f.Why)
		case f.Halted:
			p.sub = m.T.Follow.Halted
		case f.State != "set":
			p.sub = m.T.Follow.States[f.State]
		case narrow && f.Every != "":
			p.sub = f.Every
		}
		at := askedAt(f)
		if !narrow {
			if p.kind != settledAsk {
				p.title += m.T.Agenda.Colon + f.What
			}
			if f.State == "set" && !f.Halted {
				p.sub = f.Every
			}
			p.sub = dotted(at.Format("15:04"), p.sub)
		}
		point(p, at)
	}
	most := 0
	if narrow {
		most = abreast
	}
	return abreastOf(timed, n, most), rowsOf(whole)
}

func hourOf(t time.Time) float32 { return float32(t.Hour()) + float32(t.Minute())/60 }

// daysTo counts days of the calendar, at whatever hour; one can have 23 or 25 hours.
func daysTo(from, to time.Time) int {
	return int((midnightOf(to).Sub(midnightOf(from)).Hours()+48*365*24)/24+.5) - 48*365
}

// abreastOf gives those at the same time a place each. With most, those that
// have none are kept together.
func abreastOf(all []piece, days, most int) (out []piece) {
	for day := range days {
		var here []piece
		for _, p := range all {
			if p.day == day {
				here = append(here, p)
			}
		}
		slices.SortStableFunc(here, func(a, b piece) int {
			switch {
			case a.from != b.from:
				return map[bool]int{true: -1, false: 1}[a.from < b.from]
			case a.to != b.to: // the longer one first
				return map[bool]int{true: -1, false: 1}[a.to > b.to]
			}
			return 0
		})
		for len(here) > 0 {
			// One group: each overlaps with another of it.
			n, end := 1, here[0].to
			for n < len(here) && here[n].from < end {
				end = max(end, here[n].to)
				n++
			}
			group := here[:n]
			here = here[n:]
			var free []float32 // when each place is free again
			for i := range group {
				p := &group[i]
				p.lane = slices.IndexFunc(free, func(until float32) bool { return until <= p.from })
				if p.lane < 0 {
					p.lane = len(free)
					free = append(free, 0)
				}
				free[p.lane] = p.to
			}
			of := len(free)
			if most > 0 && of > most {
				rest := piece{day: day, from: 24}
				for _, p := range group {
					if p.lane >= most {
						rest.rest = append(rest.rest, p)
						rest.from, rest.to = min(rest.from, p.from), max(rest.to, p.to)
					}
				}
				group = append(slices.DeleteFunc(group, func(p piece) bool { return p.lane >= most }), rest)
				of = most
			}
			for _, p := range group {
				p.of, p.squeezed = of, len(free) > of
				out = append(out, p)
			}
		}
	}
	return out
}

// rowsOf puts bands that share a day below each other.
func rowsOf(all []band) []band {
	slices.SortStableFunc(all, func(a, b band) int { return a.from - b.from })
	var free []int
	for i := range all {
		b := &all[i]
		b.row = slices.IndexFunc(free, func(day int) bool { return day < b.from })
		if b.row < 0 {
			b.row = len(free)
			free = append(free, 0)
		}
		free[b.row] = b.to
	}
	return all
}

// agendaBar is the top of the page.
func (m *Model) agendaBar(end func()) {
	t := m.T.Agenda
	top := ui.Column().DragWindow().Style(s.Height(barHeight), s.NoShrink(true))
	size := top.Size()
	top.Children(func() {
		ui.Row().Style(s.Width(s.Fill), s.MaxWidth(agendaWide), s.AlignSelf(s.Center), s.Height(barHeight), s.Gap(6),
			besideButtons(28, 24, func() float32 { return max(0, size.Get().Width-agendaWide) / 2 })).Children(func() {
			m.backButton(nil)
			ui.Text(m.T.Dates.Title).Style(heading, s.NoWrap(true), s.Margin(0, 8, 0, 0))
			turn := func(by int) func() {
				return func() {
					first, n := m.daysNow()
					m.turnTo(func(c *calendar) { c.At = first.AddDate(0, 0, by*n) })
				}
			}
			iconButton(icons.ChevronLeft, t.Back, turn(-1))
			button(t.Today, nil, plain, func() { m.turnTo(func(c *calendar) { c.At = time.Time{} }) })
			iconButton(icons.ChevronRight, t.On, turn(1))
			ui.Text(func() string {
				if first, n := m.span(); n > 1 {
					return t.Span(first, first.AddDate(0, 0, n-1))
				} else {
					return m.T.Dates.Day(first)
				}
			}).Style(strong, digits, oneLine, s.MinWidth(0))
			ui.Spacer()
			ui.DynamicOn(func() string {
				if c := m.agenda.Get(); !c.Day {
					return c.With.ID + "\n" + c.With.Name
				}
				return "\n"
			}, func(k string) {
				if p := ui.Untrack(m.agenda.Get).With; k != "\n" {
					ui.Row().Style(s.Height(26), s.Padding(0, 2, 0, 4), s.Gap(5), s.Radius(13), s.Background(quiet), s.Align(s.Center), s.NoShrink(true)).Children(func() {
						m.portrait(p.ID, p.Name, false, 20)
						ui.Text(p.Name).Style(s.FontSize(12), s.NoWrap(true))
						iconButton(icons.X, t.Drop(p.Name), func() { m.turnTo(func(c *calendar) { c.With = desk.Named{} }) }).Style(s.Width(22), s.Height(22))
					})
				}
			})
			ui.Show(func() bool { return m.snap.Get().Dates != nil }, m.newDate)
			ui.Show(func() bool { return m.agenda.Get().Got.Colleagues }, m.colleagues)
			view := ui.NewSignal(0)
			ui.Watch(func() bool { return m.agenda.Get().Day }, func(day, _ bool) { view.Set(map[bool]int{true: 1}[day]) })
			if ui.Untrack(m.agenda.Get).Day {
				view.Set(1)
			}
			ui.Segmented(view, t.Week, t.Day).Label(t.Kind).OnChange(func() {
				day := view.Peek() == 1
				m.turnTo(func(c *calendar) {
					// The day of a week that has today in it is today.
					if first, _ := m.daysNow(); day && !c.At.IsZero() && daysTo(first, m.now.Peek()) >= 0 && daysTo(first, m.now.Peek()) < 7 {
						c.At = time.Time{}
					}
					c.Day = day
				})
			})
			if end != nil {
				end()
			}
		})
	})
}

// agendaWide is as wide as the days get.
const agendaWide = 1120

// colleagues is the button for whose calendar shows beside the user's.
func (m *Model) colleagues() {
	t, shows := m.T.Agenda, ui.NewSignal(false)
	b := button(t.Look, icons.Users, bare, func() { shows.Set(!shows.Peek()) })
	circle := func() []desk.Named { return m.agenda.Get().Got.Circle }
	ids := func() []string {
		out := []string{}
		for _, p := range m.agenda.Peek().Got.Circle {
			out = append(out, p.ID)
		}
		return out
	}
	ui.Popover(b, shows, func(panel ui.Element) {
		panel.Style(s.Padding(8), s.Width(280), s.Radius(12), s.Gap(2))
		ui.For(circle, func(p desk.Named) string { return p.ID }, func(p desk.Named) {
			ui.Row().Style(s.Gap(4), s.Align(s.Center)).Children(func() {
				who := ui.ButtonBase().Label(t.Show(p.Name)).Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Gap(8), s.Padding(5, 8), s.Radius(8), s.Grow(1), s.MinWidth(0), s.Hover(s.Background(quiet)), s.FocusVisible(s.Background(quiet)))
				who.OnClick(func() {
					shows.Set(false)
					if !m.agenda.Peek().Day {
						m.turnTo(func(c *calendar) { c.With = p })
					}
				}).Children(func() {
					m.portrait(p.ID, p.Name, false, 24)
					ui.Text(p.Name).Style(normal, oneLine)
				})
				iconButton(icons.X, t.Drop(p.Name), func() {
					if m.agenda.Peek().With.ID == p.ID {
						m.agenda.Update(func(c calendar) calendar { c.With = desk.Named{}; return c })
					}
					m.readAgenda(slices.DeleteFunc(ids(), func(id string) bool { return id == p.ID }))
				}).Disabled(m.locked)
			})
		})
		ui.Show(func() bool { return len(circle()) < desk.MostCalendars }, func() {
			who := ui.NewSignal("")
			all := m.folk(func(c desk.Contact) bool { return c.App == desk.Lark || c.App == desk.DingTalk })
			ui.Combobox(who, all.names).Placeholder(t.Add).Label(t.Add).Style(s.Width(s.Fill), s.Margin(6, 0, 0, 0)).Disabled(m.locked)
			ui.Watch(who.Get, func(name, _ string) {
				if key := all.keys[name]; key != "" {
					who.Set("")
					m.readAgenda(append(ids(), key))
				}
			})
		})
		ui.Text(m.T.Calendars.Sub).Style(small, s.Padding(6, 8, 2, 8))
	})
}

// agendaCard are the days themselves.
func (m *Model) agendaCard() {
	m.readAgenda(nil)
	m.macMissing()
	// What is taken changes during the day, and what is asked with every click.
	ui.Watch(func() string { return fmt.Sprint(m.now.Get().Unix()/600, m.today(), m.agendaKey(), m.MacAccess.Get()) }, func(string, string) { m.readAgenda(nil) })
	t := m.T.Agenda
	ui.DynamicOn(func() string {
		first, n := m.span()
		return fmt.Sprint(first, n, m.today(), m.agenda.Get().With, m.got(), m.agendaKey())
	}, func(string) {
		ui.Untrack(func() bool {
			first, n := m.span()
			x := m.got()
			timed, whole := m.laid(first, n, x)
			if len(timed)+len(whole) == 0 && m.snap.Get().Follow != nil {
				ui.Text(m.T.Follow.Hint).Style(small, s.Padding(0, 4))
			}
			tell := func(text, why string) {
				if text == "" {
					return
				}
				ui.Row().Style(s.Gap(8), s.Padding(0, 4), s.Align(s.Center)).Children(func() {
					ui.Icon(icons.Unplug).Style(s.Width(14), s.Height(14), s.TextColor(amber), s.NoShrink(true))
					ui.Text(text).Style(small, s.Grow(1), s.MinWidth(0))
					m.larkButton(why, readCalendar, func() { m.readAgenda(nil) })
				})
			}
			tell(t.Because(x.Why), x.Why)
			// The user's own can be read, and only when others are busy cannot.
			if x.Why == "" && slices.ContainsFunc(x.People, func(p desk.Beside) bool { return p.Why == "scope" }) {
				tell(t.Unseen["scope"], "scope")
			}
			for _, text := range t.Missing(x.Unread) {
				tell(text, "")
			}
			m.hoursOf(first, n, x, timed, whole)
			return true
		})
	})
}

// agendaKey is what of the snapshot stands in the days.
func (m *Model) agendaKey() string {
	x := m.snap.Get()
	out := fmt.Sprint(x.Follow == nil, x.Absent, m.dates().Made, m.dates().Gone)
	if x.Away != nil {
		out += fmt.Sprint(x.Away.On, x.Away.From, x.Away.To)
	}
	if x.Net != nil {
		for _, k := range x.Net.People {
			out += k.Zone
			for _, o := range k.Own {
				if o.What == "birthday" && o.Sure {
					out += k.Name + o.Text
				}
			}
		}
	}
	for _, f := range x.Follow {
		f.Times = nil
		out += fmt.Sprint(f)
	}
	return out
}

// moving is a question on its way to another time. held is how far below its
// top the pointer has it.
type moving struct {
	follow desk.Follow
	held   *float32
}

// aim is where it would go.
type aim struct {
	day int
	at  float32
}

func (m *Model) hoursOf(first time.Time, n int, x desk.Agenda, timed []piece, whole []band) {
	t := m.T.Agenda
	low, high := float32(dawn), float32(dusk)
	for _, p := range timed {
		low, high = min(low, float32(int(p.from))), max(high, float32(int(p.to+.99)))
	}
	tall := (high - low) * hourHigh
	columns, week := n, n > 1
	if !week {
		columns = 1 + len(x.People)
	}
	share := func(i int) s.Attr {
		if !week && i == 0 && columns > 1 {
			return s.Grow(1.8)
		}
		return s.Grow(1)
	}
	now := daysTo(first, ui.Untrack(m.now.Get))
	target := ui.NewSignal(aim{day: -1})
	ui.Column().Style(card).Children(func() {
		// Who or which day.
		ui.Row().Style(s.Height(44), s.NoShrink(true)).Children(func() {
			ui.Box().Style(s.Width(gutter), s.NoShrink(true))
			for i := range columns {
				if !week {
					ui.Row().Style(share(i), s.Basis(0), s.MinWidth(0), s.Height(s.Fill), s.Align(s.Center), s.Gap(8), s.Padding(0, 10)).Children(func() {
						if i == 0 {
							ui.Text(m.T.Net.Me).Style(strong)
							return
						}
						p := x.People[i-1]
						m.portrait(p.ID, p.Name, false, 24)
						ui.Text(p.Name).Style(strong, oneLine)
					})
					continue
				}
				day := first.AddDate(0, 0, i)
				b := ui.ButtonBase().Label(m.T.Dates.Day(day)).Style(share(i), s.Basis(0), s.MinWidth(0), s.Height(s.Fill), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(quiet)), s.FocusVisible(s.Background(quiet)))
				b.OnClick(func() { m.turnTo(func(c *calendar) { c.At, c.Day = day, true }) }).Children(func() {
					text := t.Weekday(day) + " " + itoa(day.Day())
					if i == now {
						pill(text, tone{s.Hex("#ffffff"), s.LightDark(s.Hex("#3157d5"), s.Hex("#4c6fe8"))})
						return
					}
					e := ui.Text(text).Style(s.FontSize(12), s.FontWeight(s.Medium), digits, s.NoWrap(true))
					if i > 4 {
						e.Style(s.TextColor(gray))
					}
				})
			}
		})
		if len(whole) > 0 {
			m.bands(whole, n, share)
		}
		line()
		ui.Row().Style(s.Height(tall+10), s.NoShrink(true)).Children(func() {
			ui.Box().Style(s.Width(gutter), s.Height(s.Fill), s.NoShrink(true), s.Position(s.Relative)).Children(func() {
				for h := int(low) + 1; h <= int(high); h++ {
					ui.Text(fmt.Sprintf("%d:00", h)).Style(s.Position(s.Absolute), s.Top((float32(h)-low)*hourHigh-8), s.Right(8), s.FontSize(11), s.LineHeight(1.4), s.TextColor(gray), digits)
				}
			})
			for i := range columns {
				col := ui.Box().Style(share(i), s.Basis(0), s.MinWidth(0), s.Height(s.Fill), s.Position(s.Relative))
				col.Draw(func(p *ui.Painter, r ui.Rect) {
					if week && i == now {
						p.Fill(ui.Rect{X: r.X, Y: r.Y, W: r.W, H: tall}, todayTint, 0)
					}
					p.Fill(ui.Rect{X: r.X, Y: r.Y, W: 1, H: r.H}, hairline, 0)
					for h := float32(1); h <= high-low; h++ {
						p.Fill(ui.Rect{X: r.X, Y: r.Y + h*hourHigh, W: r.W, H: 1}, hairline, 0)
					}
				})
				var begun func()
				if week || i == 0 {
					m.takesMoves(col, first, i, low, high, target)
					begun = m.newHere(col, first.AddDate(0, 0, i), low, high)
				}
				col.Children(func() {
					if !week && i > 0 {
						m.theirs(x.People[i-1], x.Leaves, first, low, high)
						return
					}
					right := float32(4)
					if week && m.agenda.Peek().With.ID != "" {
						right = 11
						for _, p := range x.People {
							m.strips(p, x.Leaves, first.AddDate(0, 0, i), low, high)
						}
					}
					if i == now {
						at := func() float32 { return hourOf(m.now.Get().Local()) }
						ui.Show(func() bool { return at() >= low && at() <= high }, func() {
							ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Right(0), s.Height(2), s.Background(red), s.Top(func() float32 { return (at()-low)*hourHigh - 1 }))
							ui.Box().Style(s.Position(s.Absolute), s.Left(-3), s.Width(8), s.Height(8), s.Radius(4), s.Background(red), s.Top(func() float32 { return (at()-low)*hourHigh - 4 }))
						})
					}
					within := func(side float32, which func(piece) bool) {
						// No height, so that a click beside them reaches the day.
						ui.Box().Style(s.Position(s.Absolute), s.Left(3), s.Right(side), s.Top(0), s.Height(0)).Children(func() {
							for _, p := range timed {
								if p.day == i && which(p) {
									m.pieceOf(p, first, low, week)
								}
							}
						})
					}
					within(right, func(p piece) bool { return !p.squeezed || p.rest != nil })
					within(right+moreWide, func(p piece) bool { return p.squeezed && p.rest == nil })
					begun()
					ui.Show(func() bool { return target.Get().day == i }, func() {
						ui.Row().Style(s.Position(s.Absolute), s.Left(0), s.Right(0), s.Height(20), s.Align(s.Center), s.Top(func() float32 { return (target.Get().at-low)*hourHigh - 10 })).Children(func() {
							ui.Box().Style(s.Height(2), s.Grow(1), s.Background(accent))
							ui.Text(func() string { return clockOf(target.Get().at) }).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.Padding(1, 6), s.Radius(6), s.Background(cardColor), s.BorderWidth(1), s.BorderColor(accent), s.TextColor(accent), digits)
						})
					})
				})
			}
		})
	})
}

var todayTint = s.LightDark(s.RGBA(49, 87, 213, 0.03), s.RGBA(142, 166, 255, 0.05))

func clockOf(at float32) string {
	n := int(at*60 + .5)
	return fmt.Sprintf("%02d:%02d", n/60, n%60)
}

// takesMoves lets a question be dropped on another time, by the quarter.
func (m *Model) takesMoves(col ui.Element, first time.Time, day int, low, high float32, target *ui.Signal[aim]) {
	where := func(v moving, at ui.Point) float32 {
		hour := low + (at.Y-col.Bounds().Y-*v.held)/hourHigh
		return min(max(float32(int(hour*4+.5))/4, low), min(high, 23.75))
	}
	col.OnDragMove(func(v moving, at ui.Point) { target.Set(aim{day, where(v, at)}) })
	col.OnDragOver(func(v moving, over bool) {
		if !over && target.Peek().day == day {
			target.Set(aim{day: -1})
		}
	})
	col.OnDrop(func(v moving, at ui.Point) {
		to := clockOf(where(v, at))
		target.Set(aim{day: -1})
		if v.follow.Every == "" {
			to = first.AddDate(0, 0, day).Format(time.DateOnly) + " " + to
		}
		if to != m.timeOf(v.follow) {
			m.moveTo(v.follow, to)
		}
	})
}

// timeOf is the time of a question as the service takes it.
func (m *Model) timeOf(f desk.Follow) string {
	if f.Every != "" {
		return f.Due.Local().Format("15:04")
	}
	return f.Due.Local().Format("2006-01-02 15:04")
}

// moveTo gives a question another time. It can be taken back as long as the old
// one is still to come.
func (m *Model) moveTo(f desk.Follow, to string) {
	delete(m.moved, f.ID)
	if f.Due.After(time.Now()) {
		m.moved[f.ID] = m.timeOf(f)
	}
	m.Do(desk.Action{Do: desk.FollowMove, ID: f.ID, Name: f.Name, Text: to})
}

// bands are what lasts for whole days, over the hours.
func (m *Model) bands(all []band, n int, share func(int) s.Attr) {
	rows := 0
	for _, b := range all {
		rows = max(rows, b.row+1)
	}
	ui.Row().Style(s.Height(float32(rows)*24+6), s.NoShrink(true), s.Align(s.Start)).Children(func() {
		ui.Text(m.T.Agenda.AllDay).Style(s.Width(gutter), s.NoShrink(true), s.Padding(3, 8, 0, 2), s.TextAlign(s.End), s.FontSize(11), s.LineHeight(1.15), s.TextColor(gray), s.MaxLines(2))
		ui.Box().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Height(s.Fill), s.Position(s.Relative)).Children(func() {
			for _, b := range all {
				at, wide := 100*float32(b.from)/float32(n), 100*float32(b.to-b.from+1)/float32(n)
				ui.Box().Style(s.Position(s.Absolute), s.Left(s.Percent(at)), s.Width(s.Percent(wide)), s.Top(float32(b.row)*24), s.Height(22), s.Padding(0, 3)).Children(func() {
					look := s.Of(s.Width(s.Fill), s.Height(22), s.Radius(5), s.Padding(0, 7), s.Align(s.Center), s.Direction(s.Horizontal), s.Background(b.look.tint))
					text := func() {
						ui.Text(b.title).Style(s.FontSize(12), s.FontWeight(s.Medium), s.LineHeight(1.35), s.TextColor(b.look.ink), oneLine, s.MinWidth(0))
					}
					if b.plan == nil {
						ui.Row().Style(look).Tooltip(b.title).Children(text)
						return
					}
					m.opens(ui.ButtonBase().Label(b.title).Style(look), text, func(func()) { m.aboutPlan(*b.plan) })
				})
			}
		})
	})
}

// opens makes a button with more about it beside it.
func (m *Model) opens(b ui.Element, face func(), more func(shut func())) {
	open := ui.NewSignal(false)
	b.OnClick(func() { open.Set(!open.Peek()) }).Children(face)
	ui.Popover(b, open, func(panel ui.Element) {
		panel.Style(s.Width(350), s.Padding(14, 16), s.Gap(8), s.Radius(12))
		more(func() { open.Set(false) })
	}, ui.Placement{Side: ui.SideRight, Offset: 6})
}

// pieceOf draws one of them.
func (m *Model) pieceOf(p piece, first time.Time, low float32, week bool) {
	t := m.T.Agenda
	tall := (p.to-p.from)*hourHigh - 2
	b := ui.ButtonBase().Style(s.Position(s.Absolute), s.Top((p.from-low)*hourHigh+1), s.Height(tall), s.Padding(0, 2, 0, 0), s.Align(s.Stretch))
	if p.rest != nil {
		b.Style(s.Right(0), s.Width(moreWide)).Label(t.More(len(p.rest))).OnClick(func() {
			m.turnTo(func(c *calendar) { c.At, c.Day = first.AddDate(0, 0, p.day), true })
		}).Children(func() {
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Radius(6), s.Background(quiet), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(quietOver))).Children(func() {
				ui.Text("+"+itoa(len(p.rest))).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(gray), digits)
			})
		})
		return
	}
	wide := 100 / float32(p.of)
	b.Style(s.Left(s.Percent(wide*float32(p.lane))), s.Width(s.Percent(wide)))
	ink, sub := s.Palette.Text, gray
	look := []s.Attr{s.Background(cardColor), s.BorderWidth(1), s.Padding(1, 5)}
	switch p.kind {
	case mine, agreed:
		ink, sub = accent, accent
		look = []s.Attr{s.Background(accentTint), s.Padding(2, 5, 2, 9)}
	case toAsk:
		look = append(look, s.BorderColor(accent), s.BorderStyle(s.Dashed))
	case toNod:
		sub = amber
		look = append(look, s.BorderColor(amber), s.BorderStyle(s.Dashed))
	case settledAsk:
		ink = gray
		look = append(look, s.BorderColor(hairline))
	}
	fox := p.kind >= toAsk
	name := dotted(m.T.Dates.Day(first.AddDate(0, 0, p.day))+" "+clockOf(p.clock), p.title, p.sub)
	b.Label(name).Tooltip(name)
	if fox && p.kind != settledAsk && !p.again {
		held := new(float32)
		dragging := false
		b.OnPointerMove(func(_, y float32) {
			if !dragging {
				*held = y
			}
		})
		b.OnDragging(func(on bool) { dragging = on })
		b.DragFrom(func() any {
			if m.locked.Peek() {
				return nil
			}
			return moving{p.follow, held}
		})
	}
	m.opens(b, func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Radius(6), s.Overflow(s.Clip), s.Position(s.Relative)).Style(look...).Children(func() {
			if !fox {
				ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(3), s.Height(s.Fill), s.Background(accent))
			}
			ui.Row().Style(s.Gap(4), s.Align(s.Center), s.NoShrink(true), s.MinHeight(19)).Children(func() {
				if fox {
					ui.Image(icons.Fox).Style(s.Width(14), s.Height(14), s.NoShrink(true))
				}
				ui.Text(p.title).Style(s.FontSize(12), s.FontWeight(s.Medium), s.LineHeight(1.35), s.TextColor(ink), oneLine, s.MinWidth(0), s.Grow(1))
				if p.kind == settledAsk {
					ui.Icon(icons.Check).Style(s.Width(12), s.Height(12), s.TextColor(green), s.NoShrink(true))
				}
			})
			if p.sub != "" && tall > 36 {
				ui.Text(p.sub).Style(s.FontSize(11), s.LineHeight(1.35), s.TextColor(sub), s.MaxLines(max(1, int((tall-22)/15))))
			}
		})
	}, func(shut func()) {
		switch p.kind {
		case mine:
			m.aboutEvent(p.event)
		case agreed:
			m.aboutPlan(p.plan)
		default:
			m.aboutFollow(p, shut)
		}
	})
}

// known is a line of what is known about one, with a sign before it.
func known(icon *ui.SVG, text string, ink s.Color) {
	if text == "" {
		return
	}
	ui.Row().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
		ui.Icon(icon).Style(s.Width(14), s.Height(14), s.TextColor(ink), s.NoShrink(true), s.Margin(3, 0, 0, 0))
		ui.Text(text).Style(s.FontSize(12), s.LineHeight(1.6), s.TextColor(ink), s.Grow(1), s.MinWidth(0))
	})
}

func (m *Model) aboutEvent(e desk.Event) {
	t := m.T.Agenda
	title, by := e.Title, ""
	if title == "" {
		title = t.Untitled
	}
	if e.By != "" {
		by = t.By(e.By)
	}
	ui.Text(title).Style(strong)
	ui.Text(m.when(desk.When{At: e.From})+" – "+e.To.Local().Format("15:04")).Style(small, digits)
	known(icons.House, e.Where, s.Palette.Text)
	known(icons.Users, by, s.Palette.Text)
	known(icons.CalendarDays, t.Theirs, gray)
}

func (m *Model) aboutPlan(p desk.Agreed) {
	ui.Text(p.Title).Style(strong)
	ui.Text(m.when(p.When)).Style(small, digits)
	m.planMore(p)
}

// planMore is what the entry itself does not say, and the button to take it back.
func (m *Model) planMore(p desk.Agreed) {
	t := m.T.Dates
	note := ""
	switch {
	case p.Yours:
		note = t.Yours
	case p.Invited:
		note = t.Invited
	case p.Waiting:
		note = t.Waiting
	case p.Moved:
		note = t.Moved
	}
	known(icons.CalendarDays, note, s.Palette.Text)
	ui.Column().Style(s.Gap(2)).Children(func() { m.said(p.Plan) })
	if !p.Yours {
		ui.Row().Children(func() {
			button(t.Undo, nil, plain, m.press(desk.DateUndo, p.ID, p.Title)).Label(t.Undo + " " + p.Title).Disabled(m.locked)
		})
	}
}

// aboutFollow is a question with what is to happen or what came of it, and the
// buttons to change it.
func (m *Model) aboutFollow(p piece, shut func()) {
	t, f := m.T.Agenda, p.follow
	title := t.Ask(f.Name)
	if p.kind == settledAsk {
		title = t.Asked(f.Name)
	}
	ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
		ui.Image(icons.Fox).Style(s.Width(28), s.Height(28), s.NoShrink(true))
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(title+m.T.Agenda.Colon+f.What).Style(strong, s.MaxLines(3))
			ui.Text(dotted(m.when(desk.When{At: askedAt(f)}), m.T.Kind(f.App, f.Scope))).Style(small, digits)
		})
	})
	m.followMore(p, shut)
}

func (m *Model) followMore(p piece, shut func()) {
	t, w, f := m.T.Agenda, m.T.Follow, p.follow
	over, writing := p.kind == settledAsk, ui.NewSignal(false)
	if f.Text != "" && !p.again {
		ui.Column().Style(s.Background(quiet), s.Radius(8), s.Padding(8, 10)).Children(func() {
			ui.Text(f.Text).Style(s.FontSize(12), s.LineHeight(1.5), s.MaxLines(6))
		})
	}
	ink := s.Color(s.Palette.Text)
	if p.kind == toNod {
		ink = amber
	}
	known(icons.MessageCircle, ui.Untrack(func() string { return m.followNote(f) }), ink)
	if f.Every != "" && !over {
		known(icons.RefreshCw, dotted(f.Every, t.Repeats), s.Palette.Text)
	}
	if f.State == "set" {
		known(icons.Eye, t.Then, gray)
	}
	if f.From != "" {
		known(icons.SquareTerminal, w.From(f.From), gray)
	}
	ui.Row().Style(s.Gap(8), s.Margin(4, 0, 0, 0), s.Wrap(true)).Children(func() {
		if !over {
			if f.State == "ask" && !m.narrow() {
				button(w.See, nil, primary, func() { shut(); m.Go(pageHome) }).Label(w.See + " " + f.Name)
			}
			button(w.Move, icons.Clock, plain, func() {}).Label(w.Move + " " + f.Name).Disabled(m.locked).PopoverMenuButton(func(menu *ui.Menu) {
				g := f
				g.CanSkip = false // it has a button here
				m.otherTimes(menu, g, func() { writing.Set(true) })
			})
			if f.CanSkip && !p.again {
				button(w.Skip, nil, plain, m.press(desk.FollowSkip, f.ID, f.Name)).Label(w.Skip + " " + f.Name).Disabled(m.locked)
			}
			no := w.Cancel
			if f.Every != "" {
				no = t.NoMore
			}
			button(no, nil, plain, m.press(desk.FollowCancel, f.ID, f.Name)).Label(no + " " + f.Name).Disabled(m.locked)
		}
		c := desk.Chat{ID: f.Chat, App: f.App, Name: f.Name, Scope: f.Scope, Who: f.Who}
		if m.chatOpens(f.App) {
			iconButton(icons.ExternalLink, m.T.OpenChat[f.App]+" "+f.Name, m.about(c, desk.OpenChat))
		}
	})
	ui.Show(writing.Get, func() { m.writeTime(f, func() { writing.Set(false) }) })
}

// offOn tells whether somebody is on leave on a day.
func offOn(p desk.Beside, leaves []desk.Gone, day time.Time) bool {
	key := day.Format(time.DateOnly)
	in := func(from, to string) bool { return from != "" && from <= key && key <= max(from, to) }
	return slices.ContainsFunc(leaves, func(l desk.Gone) bool { return l.ID == p.ID && in(l.Day, l.Last) }) ||
		slices.ContainsFunc(p.Slots, func(e desk.Event) bool { return e.Leave && in(e.Day, e.Last) })
}

// takenOn are the hours of a day that are taken.
func takenOn(p desk.Beside, day time.Time, low, high float32) (out []piece) {
	end := midnight(day, 1)
	for _, e := range p.Slots {
		from, to := e.From.Local(), e.To.Local()
		if e.Leave || !to.After(day) || !from.Before(end) {
			continue
		}
		x := piece{event: e, from: low, to: high}
		if from.After(day) {
			x.from = max(low, hourOf(from))
		}
		if to.Before(end) {
			x.to = min(high, hourOf(to))
		}
		if x.to > x.from {
			out = append(out, x)
		}
	}
	return out
}

// strips are the hours at which a colleague is taken, along the edge of a day.
func (m *Model) strips(p desk.Beside, leaves []desk.Gone, day time.Time, low, high float32) {
	bar := func(from, to float32, tip string, c s.Color) {
		ui.Box().Tooltip(tip).Style(s.Position(s.Absolute), s.Right(3), s.Width(6), s.Top((from-low)*hourHigh+1), s.Height((to-from)*hourHigh-2), s.Radius(3), s.Background(c))
	}
	if offOn(p, leaves, day) {
		bar(low, high, m.T.Agenda.Away(p.Name), amberTint)
		return
	}
	for _, x := range takenOn(p, day, low, high) {
		bar(x.from, x.to, p.Name+m.T.Agenda.Colon+m.takenText(x.event), s.LightDark(s.Hex("#c3cad6"), s.Hex("#565d69")))
	}
}

func (m *Model) takenText(e desk.Event) string {
	what := e.Title
	if what == "" {
		what = m.T.Agenda.Taken
	}
	if e.Day != "" {
		return dotted(m.T.Agenda.AllDay, what)
	}
	return e.From.Local().Format("15:04") + "–" + e.To.Local().Format("15:04") + "  " + what
}

// theirs is the day of a colleague in a column of its own.
func (m *Model) theirs(p desk.Beside, leaves []desk.Gone, day time.Time, low, high float32) {
	t := m.T.Agenda
	block := func(from, to float32, text, tip string, look tone) {
		ui.Column().Tooltip(tip).Style(s.Position(s.Absolute), s.Left(4), s.Right(4), s.Top((from-low)*hourHigh+1), s.Height((to-from)*hourHigh-2), s.Radius(6), s.Background(look.tint), s.Padding(3, 8), s.Overflow(s.Clip)).Children(func() {
			ui.Text(text).Style(s.FontSize(11), s.LineHeight(1.35), s.TextColor(look.ink), s.MaxLines(2))
		})
	}
	taken := takenOn(p, day, low, high)
	note := ""
	switch {
	case offOn(p, leaves, day):
		block(low, high, t.Away(p.Name), t.Away(p.Name), toneWait)
		return
	case p.Why != "":
		note = t.Hidden(p.Why)
	case len(p.Slots) == 0:
		note = t.Blank
	}
	if note != "" {
		ui.Text(note).Style(s.Position(s.Absolute), s.Left(10), s.Right(8), s.Top(8), s.FontSize(11), s.LineHeight(1.45), s.TextColor(gray))
	}
	for _, x := range taken {
		what := x.event.Title
		if what == "" {
			what = t.Taken
		}
		block(x.from, x.to, what, m.takenText(x.event), tone{gray, quietOver})
	}
}
