package view

import (
	"encoding/json"
	"fmt"
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// farthest is as far ahead as a leave of the user can end, in days, as the
// service has it.
const farthest = 120

// dayOf reads a day as the calendars have it: its midnight on this computer.
func dayOf(day string) time.Time {
	t, _ := time.ParseInLocation(time.DateOnly, day, time.Local)
	return t
}

func midnight(t time.Time, days int) time.Time {
	y, m, d := t.Local().Date()
	return time.Date(y, m, d+days, 0, 0, 0, 0, time.Local)
}

// length counts both ends. A day can have 23 or 25 hours.
func length(r ui.DateRange) int { return int(r.End.Sub(r.Start).Hours()/24+0.5) + 1 }

func (m *Model) today() string { return m.now.Get().Local().Format(time.DateOnly) }

// onLeaves is the part of the page about leaves. It shows whether or not dates
// are looked for in messages.
func (m *Model) onLeaves() {
	t, at := m.T.Leaves, m.snap.Get
	section(t.Mine, func() {
		ui.DynamicOn(func() string { return fmt.Sprintf("%+v %s", at().Away, m.today()) }, func(string) {
			if x := ui.Untrack(at).Away; x != nil && x.On {
				m.myLeave(x)
				return
			}
			ui.Row().Style(row).Children(func() {
				glyph(icons.Sun, toneQuiet, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
					ui.Text(t.None).Style(strong)
					ui.Text(t.NoneSub).Style(small)
				})
				button(t.Set, nil, primary, func() { m.planLeave() }).Disabled(m.locked)
			})
		})
		line()
		ui.Row().Style(row).Children(func() {
			ui.Text(m.meanwhile).Style(small, s.Grow(1), s.MinWidth(0))
			ui.Show(func() bool { return !m.covers() }, func() { button(t.Choose, nil, plain, m.toAll) })
		})
	})
	section(t.Others, func() {
		rows(func() []desk.Absence { return at().Absent }, m.absence)
		ui.Show(func() bool { return len(at().Absent) > 0 }, line)
		ui.Row().Style(row).Children(func() {
			ui.Text(func() string {
				if len(at().Absent) == 0 {
					return t.NoOthers
				}
				return ""
			}).Style(small, s.Grow(1))
			button(t.Add, icons.Plus, plain, func() { m.absent.Set(&absent{}) }).Disabled(m.locked)
		})
	})
}

func (m *Model) covers() bool {
	x := m.snap.Get()
	return x.All || x.WeChatAll || m.covered() > 0
}

// meanwhile says whether anybody gets an answer during a leave, which does not
// switch on-call on.
func (m *Model) meanwhile() string {
	t := m.T.Leaves
	switch x := m.snap.Get(); {
	case !m.covers():
		return t.NotCover
	case x.Paused || x.Trial:
		now := m.mood()
		return dotted(now.title, now.sub)
	case x.All || x.WeChatAll:
		return t.CoveredAll
	}
	return t.Covered(m.covered())
}

// usually is who decides for the user anyway.
func (m *Model) usually() {
	t, at := m.T.Leaves, m.snap.Get
	ui.Show(func() bool { return at().Delegates != nil }, func() {
		ui.Text(func() string {
			if len(at().Delegates) == 0 {
				return t.NobodyYet
			}
			return t.UsualSub
		}).Style(small)
		ui.ScrollView().Style(s.MaxHeight(150)).Children(func() {
			ui.Column().Style(s.Gap(6)).Children(func() {
				ui.For(func() []desk.Delegate { return at().Delegates }, func(x desk.Delegate) string { return x.ID }, func(x desk.Delegate) {
					ui.Column().Style(s.NoShrink(true)).Children(func() {
						ui.Text(m.scopeOf(x)).Style(small)
						ui.Text(deciders(x)).Style(strong)
					})
				})
			})
		})
	})
}

// myLeave is the user's own, on its page and on the Overview.
func (m *Model) myLeave(x *desk.Away) {
	t := m.T.Leaves
	ui.Row().Style(row).Children(func() {
		glyph(icons.Sun, toneAccent, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			soon := ""
			if x.From > ui.Untrack(m.today) {
				soon = t.Soon
			}
			ui.Text(dotted(x.Days, soon)).Style(strong)
			for _, r := range x.Rules {
				ui.Text(r).Style(small)
			}
			if x.From != "" && x.Opens == "" {
				mark := t.Unmarked
				if x.Mark {
					mark = t.Marked
				}
				ui.Text(mark).Style(small)
			}
		})
		if x.From != "" && !m.narrow() {
			button(t.Edit, nil, plain, m.planLeave).Disabled(m.locked)
		}
		end, name := m.T.Away.End, ""
		if x.From > ui.Untrack(m.today) { // it has not begun
			end, name = t.Cancel, x.Days
		}
		button(end, nil, plain, func() { m.Do(desk.Action{Do: desk.EndAway, Name: name}) }).Disabled(m.locked)
	})
	if x.Opens != "" && !m.narrow() {
		line()
		m.marking(x)
	}
}

// marking switches the words in front of messages, and says how one begins now.
func (m *Model) marking(x *desk.Away) {
	t, soon := m.T.Leaves, x.From > ui.Untrack(m.today)
	from, opens, but := "", t.Bare, ""
	if soon && x.Mark {
		from = t.MarkFrom(t.Day(dayOf(x.From)))
	}
	if x.Opens != "-" {
		opens = t.Opening(x.Opens)
	}
	if x.Plain > 0 {
		but = t.But(x.Plain)
	}
	setting(t.Mark, dotted(from, opens, but), func() {
		if soon {
			button(t.StartNow, nil, plain, m.press(desk.StartAway, "", "")).Disabled(m.locked)
		}
		m.toggle(t.Mark, func() bool { a := m.snap.Get().Away; return a != nil && a.Mark }, func(on bool) {
			m.Do(desk.Action{Do: desk.MarkAway, Text: map[bool]string{true: "on", false: "off"}[on]})
		})
	})
}

func (m *Model) absence(x desk.Absence) {
	t := m.T.Leaves
	ui.Row().Style(row).Children(func() {
		m.portrait(x.ID, x.Name, false, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(x.Name).Style(strong, oneLine)
			kept := ""
			if x.Waits > 0 {
				kept = t.Kept(x.Waits)
			}
			ui.Text(dotted(t.Until(t.Span(dayOf(x.From), dayOf(x.To)), t.Day(dayOf(x.Back))), x.Why, kept)).Style(small)
		})
		button(t.Days, nil, plain, func() { m.absent.Set(&absent{x}) }).Label(t.Days + " " + x.Name).Disabled(m.locked)
		button(t.IsBack, nil, plain, m.press(desk.EndAbsence, x.ID, x.Name)).Label(t.IsBack + " " + x.Name).Disabled(m.locked)
	})
}

// daysOf chooses the first and the last day. Days before today cannot be
// chosen, but those of a leave that began on since stay. wrong says what is not
// right with them, "" for nothing.
func (m *Model) daysOf(r *ui.Signal[ui.DateRange], since string, wrong func() string) {
	t := m.T.Leaves
	past := ui.NewSignal(false)
	ui.Watch(r.Get, func(x, _ ui.DateRange) {
		if x.IsZero() {
			return
		}
		today := m.now.Peek().Local().Format(time.DateOnly)
		first := today
		if since != "" && since < today {
			first = since
		}
		past.Set(x.End.Format(time.DateOnly) < today)
		switch {
		case past.Peek():
			r.Set(ui.DateRange{})
		case x.Start.Format(time.DateOnly) < first:
			r.Set(ui.DateRange{Start: dayOf(first), End: x.End})
		}
	})
	ui.Row().Style(s.Gap(6), s.Wrap(true)).Children(func() {
		now := m.now.Peek()
		monday := 7 - (int(now.Local().Weekday())+6)%7
		for i, span := range [][2]int{{0, 0}, {1, 1}, {monday, monday + 6}, {1, 7}} {
			button(t.Quick[i], nil, plain, func() { r.Set(ui.DateRange{Start: midnight(now, span[0]), End: midnight(now, span[1])}) }).
				Style(s.Height(28), s.Padding(0, 10), s.FontSize(12))
		}
	})
	ui.Row().Children(func() { ui.RangeCalendar(r).Label(t.When) })
	ui.Text(func() string {
		x := r.Get()
		switch {
		case x.IsZero() && past.Get():
			return t.Over
		case x.IsZero():
			return t.PickDays
		}
		return dotted(t.Span(x.Start, x.End), t.Length(length(x)))
	}).Style(strong, digits)
	ui.Show(func() bool { return wrong() != "" }, func() { ui.Text(wrong).Style(small, s.TextColor(red)) })
}

// absent is the leave of a colleague in its window, without an ID for a new
// one.
type absent struct{ desk.Absence }

func (m *Model) absentDialog() {
	ui.DialogFor(m.absent, func(a *absent, panel ui.Element) {
		t := m.T.Leaves
		panel.Label(t.AddTitle).Style(s.Width(360), s.Padding(24), s.Gap(12), s.Radius(14))
		title := t.AddTitle
		if a.ID != "" {
			title = a.Name
		}
		ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Semibold))
		r, who := ui.NewSignal(ui.DateRange{}).OwnedWrite(), ui.NewSignal("")
		all := m.folk(func(c desk.Contact) bool { return true })
		if a.ID == "" {
			m.whoField(who, all, m.directories()).Placeholder(t.Somebody).Label(t.Person).Style(s.Width(s.Fill))
		} else {
			r.Set(ui.DateRange{Start: dayOf(a.From), End: dayOf(a.To)})
		}
		wrong := func() string {
			if x := r.Get(); !x.IsZero() && x.End.Format(time.DateOnly) < m.today() {
				return t.Over
			}
			return ""
		}
		m.daysOf(r, a.From, wrong)
		ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(8, 0, 0, 0)).Children(func() {
			button(m.T.Cancel, nil, plain, func() { m.absent.Set(nil) })
			button(t.Save, nil, primary, func() {
				x, id, name := r.Peek(), a.ID, a.Name
				if id == "" {
					id, name = all.keys[who.Peek()], who.Peek()
				}
				m.absent.Set(nil)
				m.Do(desk.Action{Do: desk.NoteAbsence, ID: id, Name: name, Text: x.Start.Format(time.DateOnly) + " " + x.End.Format(time.DateOnly)})
			}).Disabled(func() bool { return r.Get().IsZero() || wrong() != "" || a.ID == "" && all.key(who.Get()) == "" })
		})
	})
}

// planned is the user's own leave in its window. It stays there behind the
// question, so that a no leads back to it.
type planned struct{ was *desk.Away }

// planLeave opens it with what is set now.
func (m *Model) planLeave() {
	p := &planned{}
	if x := m.snap.Peek().Away; x != nil && x.On && x.From != "" {
		p.was = x
	}
	m.leaving.Set(p)
}

// ruling is one line of who decides: where, and who, both by the name shown.
type ruling struct {
	id         int
	where, who *ui.Signal[string]
	grave      *ui.Signal[bool]
}

const (
	likeAlways = iota
	someNamed
	allWait
)

func (m *Model) leaveDialog() {
	ui.DialogFor(m.leaving, func(p *planned, panel ui.Element) {
		t := m.T.Leaves
		panel.Label(t.SetTitle).Style(s.Width(700), s.Padding(24), s.Gap(16), s.Radius(14))
		r, mark, how := ui.NewSignal(ui.DateRange{}).OwnedWrite(), ui.NewSignal(true).OwnedWrite(), ui.NewSignal(likeAlways).OwnedWrite() // what is set now goes in below
		list, n := ui.NewSignalFunc([]ruling{}, nil).OwnedWrite(), 0
		with, was := ui.Untrack(m.snap.Get).AwayWith, p.was

		// Where, by the name shown: it is said again when the plan goes out.
		places, order := map[string]desk.AwayNamed{t.Everything: {Scope: "all"}}, []string{t.Everything}
		put := func(scope, prefix string, x desk.Spot) string {
			name := prefix + x.Name
			for i := 2; places[name].Scope != "" && places[name].ID != x.ID; i++ {
				name = fmt.Sprintf("%s%s (%d)", prefix, x.Name, i)
			}
			if places[name].Scope == "" {
				places[name], order = desk.AwayNamed{Scope: scope, ID: x.ID}, append(order, name)
			}
			return name
		}
		if with != nil {
			for _, x := range with.Groups {
				put("group", t.Group, x)
			}
			for _, x := range with.Projects {
				put("project", t.Project, x)
			}
		}
		all := m.folk(func(c desk.Contact) bool { return c.App == desk.Lark })
		add := func(where, who string, grave bool) {
			n++
			list.Update(func(l []ruling) []ruling {
				return append(slices.Clone(l), ruling{n, ui.NewSignal(where), ui.NewSignal(who), ui.NewSignal(grave)})
			})
		}
		if was != nil {
			r.Set(ui.DateRange{Start: dayOf(was.From), End: dayOf(was.To)})
			mark.Set(was.Mark)
			nobody := !slices.ContainsFunc(was.Plan, func(x desk.AwayRule) bool { return len(x.People) > 0 })
			switch {
			case len(was.Plan) == 0:
			case nobody && slices.ContainsFunc(was.Plan, func(x desk.AwayRule) bool { return x.Scope == "all" }):
				how.Set(allWait)
			default:
				how.Set(someNamed)
				for _, x := range was.Plan {
					where := t.Everything
					if x.Scope != "all" {
						where = put(x.Scope, map[string]string{"group": t.Group, "project": t.Project}[x.Scope], desk.Spot{ID: x.ID, Name: x.Name})
					}
					if len(x.People) == 0 {
						add(where, t.WaitThere, false)
					}
					for _, y := range x.People {
						if all.named[y.ID] == "" { // not among the contacts any more
							all.add(y.ID, y.Name, "", "")
						}
						add(where, all.named[y.ID], x.Grave)
					}
				}
			}
		}
		if len(list.Peek()) == 0 {
			add(t.Everything, "", false)
		}

		wrong := func() string {
			x := r.Get()
			switch {
			case x.IsZero():
				return ""
			case x.End.Format(time.DateOnly) < m.today():
				return t.Over
			case x.End.After(midnight(m.now.Get(), farthest-1)):
				return t.TooFar
			}
			return ""
		}
		half := func() bool {
			return how.Get() == someNamed && slices.ContainsFunc(list.Get(), func(x ruling) bool { w := x.who.Get(); return w != t.WaitThere && all.key(w) == "" })
		}

		ui.Text(t.SetTitle).Style(s.FontSize(16), s.FontWeight(s.Semibold))
		ui.Row().Style(s.Gap(28), s.Align(s.Start)).Children(func() {
			ui.Column().Style(s.Width(256), s.Gap(10), s.NoShrink(true)).Children(func() {
				caption(t.When)
				since := ""
				if was != nil {
					since = was.From
				}
				m.daysOf(r, since, wrong)
			})
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(10)).Children(func() {
				caption(t.Who)
				if with == nil {
					ui.Text(t.AloneSub).Style(small)
					m.usually()
				} else {
					ui.Segmented(how, t.Usual, t.Name, t.Wait).Label(t.Who)
					ui.Show(func() bool { return how.Get() == likeAlways }, m.usually)
					ui.Show(func() bool { return how.Get() != likeAlways }, func() {
						ui.Text(func() string { return []string{"", t.NameSub, t.WaitSub}[how.Get()] }).Style(small)
					})
					ui.Show(func() bool { return how.Get() == someNamed }, func() {
						ui.ScrollView().Style(s.MaxHeight(168)).Children(func() {
							ui.Column().Style(s.Gap(8)).Children(func() {
								ui.For(list.Get, func(x ruling) int { return x.id }, func(x ruling) {
									ui.Column().Style(s.Gap(4), s.NoShrink(true)).Children(func() {
										ui.Row().Style(s.Gap(6), s.Align(s.Center), s.NoShrink(true)).Children(func() {
											ui.Select(x.where, order).Label(t.Who).Style(s.Width(170))
											m.whoField(x.who, all, []desk.App{desk.Lark}, t.WaitThere).Placeholder(t.Somebody).Label(t.Somebody).Style(s.Grow(1), s.MinWidth(0))
											iconButton(icons.X, t.Drop, func() {
												list.Update(func(l []ruling) []ruling {
													return slices.DeleteFunc(slices.Clone(l), func(y ruling) bool { return y.id == x.id })
												})
											}).Disabled(func() bool { return len(list.Get()) < 2 })
										})
										ui.Show(func() bool { return all.key(x.who.Get()) != "" }, func() { ui.Checkbox(x.grave, t.GraveToo) })
									})
								})
							})
						})
						ui.Show(func() bool {
							return slices.ContainsFunc(list.Get(), func(x ruling) bool { return x.grave.Get() && all.key(x.who.Get()) != "" })
						}, func() {
							ui.Text(t.GraveSub).Style(small)
						})
						ui.Row().Children(func() {
							button(t.One, icons.Plus, bare, func() { add(order[min(1, len(order)-1)], "", false) }).Disabled(func() bool { return len(list.Get()) >= 12 })
						})
					})
				}
				ui.Box().Style(s.Height(1), s.Margin(4, 0), s.Background(hairline), s.NoShrink(true))
				ui.Row().Style(s.Gap(12), s.Align(s.Center)).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
						ui.Text(t.Mark).Style(strong)
						ui.Text(t.MarkSub).Style(small)
					})
					ui.Switch(mark, "").Label(t.Mark)
				})
				ui.Text(m.meanwhile).Style(small)
				ui.Show(func() bool { return !m.covers() }, func() {
					ui.Row().Children(func() {
						button(t.Choose, nil, plain, func() { m.leaving.Set(nil); m.toAll() })
					})
				})
			})
		})
		ui.Row().Style(s.Gap(8), s.Justify(s.End)).Children(func() {
			button(m.T.Cancel, nil, plain, func() { m.leaving.Set(nil) })
			button(t.Next, nil, primary, func() {
				x := r.Peek()
				out := desk.AwayPlan{From: x.Start.Format(time.DateOnly), To: x.End.Format(time.DateOnly), Mark: mark.Peek(), Wait: with != nil && how.Peek() == allWait}
				if with != nil && how.Peek() == someNamed {
					for _, l := range list.Peek() {
						to := places[l.where.Peek()]
						i := slices.IndexFunc(out.Rules, func(y desk.AwayNamed) bool { return y.Scope == to.Scope && y.ID == to.ID })
						if i < 0 {
							to.People, to.Grave, i = []string{}, true, len(out.Rules)
							out.Rules = append(out.Rules, to)
						}
						if key := all.keys[l.who.Peek()]; key != "" {
							out.Rules[i].Grave = out.Rules[i].Grave && l.grave.Peek() // for all who are named there, or for nobody
							if !slices.Contains(out.Rules[i].People, key) {
								out.Rules[i].People = append(out.Rules[i].People, key)
							}
						}
					}
					for i := range out.Rules {
						out.Rules[i].Grave = out.Rules[i].Grave && len(out.Rules[i].People) > 0
					}
				}
				text, _ := json.Marshal(out)
				m.Do(desk.Action{Do: desk.SetAway, Text: string(text)})
			}).Disabled(func() bool { return m.locked.Get() || r.Get().IsZero() || wrong() != "" || half() })
		})
	})
}

// LeaveItem is the leave in the menus: its name, and what a click does.
func (m *Model) LeaveItem() (label string, do func()) {
	t, x := m.T.Leaves, m.snap.Get()
	if x.Absent == nil {
		return "", nil
	}
	if x.Away != nil && x.Away.On {
		return t.On(x.Away.Days), func() { m.Go(pageDates) }
	}
	if !m.fits(pageDates) {
		return "", nil
	}
	return t.Menu, func() { m.Go(pageDates) }
}
