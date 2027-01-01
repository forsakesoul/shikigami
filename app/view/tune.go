package view

import (
	"slices"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// tunes tells whether anything about how a chat is answered can be set. An
// older shikigami knows of none of it.
func (m *Model) tunes(c desk.Chat) bool {
	return len(c.Levels) > 0 || c.Limit != nil || m.snap.Peek().Marks != nil || m.snap.Peek().Usual != nil
}

// most are the numbers of messages an hour to choose from: none first where
// that is possible, and the one that holds now if it is another.
func most(l *desk.Limit) []int {
	list := []int{10, 20, 30, 60}
	if l == nil {
		return list
	}
	if l.Free {
		list = append(list, 0)
	}
	if !slices.Contains(list, l.Most) {
		list = append(list, l.Most)
	}
	slices.Sort(list)
	return list
}

// tuneDialog is how one chat is answered, the same on the Mac and on a phone.
// Everything holds at once.
func (m *Model) tuneDialog() {
	ui.DialogFor(m.tuning, func(c *desk.Chat, panel ui.Element) {
		t, n := m.T.Tune, m.T.Net
		now := func() desk.Chat { return m.chatOf(c.ID) }
		// An older shikigami has the number alone, with nothing to fold it under.
		fine := ui.NewSignal(len(c.Levels) == 0)
		speaking := ui.NewSignal(false)
		trying := func() bool {
			x := now()
			return speaking.Get() && !x.Marked && x.Learn != nil && x.Learn.On == "" && x.Learn.State == "ready"
		}
		width := func() float32 {
			switch {
			case onPhone:
				return 358
			case trying(): // three answers side by side
				return 720
			}
			return 460
		}
		panel.Label(t.Title(c.Name)).Style(s.Width(width), s.MaxHeight(s.Fill), s.Padding(20), s.Gap(16), s.Radius(14))
		ui.Row().Style(s.Gap(12)).Children(func() {
			ui.Show(speaking.Get, func() {
				iconButton(icons.ChevronLeft, t.Speak.Return, func() { speaking.Set(false) })
			})
			m.likeness(*c, 36)
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(func() string {
					if trying() {
						return t.Speak.Learn.Title
					}
					if speaking.Get() {
						return t.Speak.Item
					}
					return t.Title(c.Name)
				}).Style(heading)
				ui.Text(func() string {
					if trying() {
						return c.Name + " · " + t.Speak.Learn.Unsent
					}
					if speaking.Get() {
						return c.Name + " · " + m.T.Kind(c.App, c.Scope)
					}
					return m.T.Kind(c.App, c.Scope)
				}).Style(small, oneLine)
			})
			iconButton(icons.X, n.Close, func() { m.tuning.Set(nil) })
		})
		ui.ScrollView().Style(s.MinHeight(0)).Children(func() { // a phone can be too low for all of it
			ui.Show(speaking.Get, func() {
				ui.Column().Style(s.NoShrink(true)).Children(func() { m.speak(*c, now) })
			})
			ui.Show(func() bool { return !speaking.Get() }, func() { m.tuneAll(*c, now, fine, speaking) })
		})
		ui.Show(trying, func() { m.decide(*c) })
	})
}

// tuneAll is the first page of the panel: everything but how the user writes.
func (m *Model) tuneAll(c desk.Chat, now func() desk.Chat, fine, speaking *ui.Signal[bool]) {
	t, n := m.T.Tune, m.T.Net
	ui.Column().Style(s.Gap(16), s.NoShrink(true)).Children(func() {
		if len(c.Levels) > 0 {
			m.levels(c, now)
		}
		ui.Show(func() bool { return now().Share != nil }, func() {
			ui.Text(func() string { return m.shareOf(now()) }).Style(small)
		})
		ui.Show(func() bool { return m.snap.Get().Usual != nil }, func() { m.speakRow(now, func() { speaking.Set(true) }) })
		ui.Show(func() bool { return m.snap.Get().Marks != nil }, func() {
			ui.Column().Style(s.Gap(8)).Children(func() {
				ui.Text(n.MarkTitle).Style(strong)
				m.options(n.MarkTitle, func() int { return max(slices.Index(marks, now().Mark), 0) }, func(i int) {
					m.Do(desk.Action{Do: desk.NoteMark, Tag: "chats", ID: c.ID, App: c.App, Text: marks[i]})
				}, m.follow(), n.MarkOn, n.MarkOff).Style(s.AlignSelf(s.Start))
				m.setBy(c, now, "mark")
			})
		})
		ui.Show(func() bool { x := m.snap.Get().AI; return now().Spare != "" && x != nil && x.Spare != nil }, func() {
			name := func() string {
				if x := m.snap.Get().AI; x != nil && x.Spare != nil {
					return x.Spare.Name
				}
				return ""
			}
			ui.Row().Style(s.Gap(12), s.Align(s.Center)).Children(func() {
				ui.Column().Style(s.Gap(2), s.Grow(1), s.MinWidth(0)).Children(func() {
					ui.Text(func() string { return m.T.AI.SpareChat(name()) }).Style(strong)
					ui.Text(func() string { return m.T.AI.SpareChatSub(name()) }).Style(small)
				})
				m.toggle(m.T.AI.SpareChat(ui.Untrack(name)), func() bool { return now().Spare == "on" }, func(on bool) {
					m.Do(desk.Action{Do: desk.SpareIn, ID: c.ID, App: c.App, Text: map[bool]string{true: "on", false: "off"}[on]})
				})
			})
		})
		ui.Show(func() bool { return now().Follow != nil }, func() { m.followRules(c, now) })
		if len(c.Levels) > 0 && c.Limit != nil {
			ui.Row().Style(s.Margin(0, 0, 0, -8)).Children(func() {
				ui.DynamicOn(fine.Get, func(open bool) {
					icon := icons.ChevronRight
					if open {
						icon = icons.ChevronDown
					}
					button(t.Fine, icon, bare, func() { fine.Set(!open) })
				})
			})
		}
		ui.Show(func() bool { return fine.Get() && now().Limit != nil }, func() {
			ui.Column().Style(s.Gap(8)).Children(func() {
				ui.Text(t.Most).Style(strong)
				// Another number that was set in the terminal is one of them while it holds.
				ui.DynamicOn(func() int {
					if l := now().Limit; l != nil && !slices.Contains([]int{0, 10, 20, 30, 60}, l.Most) {
						return l.Most
					}
					return 0
				}, func(int) {
					list := most(ui.Untrack(now).Limit)
					var names []string
					for _, k := range list {
						if k == 0 {
							names = append(names, t.None)
						} else {
							names = append(names, strconv.Itoa(k))
						}
					}
					m.options(t.Most, func() int {
						if l := now().Limit; l != nil {
							return max(slices.Index(list, l.Most), 0)
						}
						return 0
					}, func(i int) {
						a := desk.Action{Do: desk.ChatLimit, ID: c.ID, App: c.App}
						if list[i] != 0 {
							a.Text = strconv.Itoa(list[i])
						}
						m.Do(a)
					}, names...).Style(s.AlignSelf(s.Start))
				})
				ui.Text(func() string {
					if l := now().Limit; l != nil && l.Until.After(m.now.Get()) {
						return t.Full(l.Until)
					}
					return t.Counts
				}).Style(small)
				m.setBy(c, now, "limit")
			})
		})
		risky := func() bool { l := now().Limit; return c.App == desk.WeChat && l != nil && l.Most > 10 }
		ui.Show(func() bool { return risky() || c.App == desk.WeChat && fine.Get() }, func() {
			ui.Text(t.Risk).Style(small, s.TextColor(func() s.Color {
				if risky() {
					return amber
				}
				return s.Palette.TextMuted
			}))
		})
		if len(c.Levels) > 0 {
			ui.Text(t.Always).Style(small)
		}
		m.allRules("chat:" + c.ID)
	})
}

// levels are the ways to answer a chat, each with what it does there.
func (m *Model) levels(c desk.Chat, now func() desk.Chat) {
	t := m.T.Tune
	type seen struct {
		at     desk.Level
		undone int
	}
	at := func() seen { return seen{now().Manner(), m.undone.Get()} }
	v := ui.NewSignal(ui.Untrack(at).at)
	ui.Watch(at, func(x, _ seen) { v.Set(x.at) })
	// The number that holds now, or the one that comes with the level.
	number := func(of desk.Level, usual int) int {
		x := now()
		if x.Limit == nil {
			return 0
		}
		if x.Limit.Free || x.Manner() == of {
			return x.Limit.Most
		}
		return usual
	}
	ui.Column().Style(card).Children(func() {
		ui.RadioGroup(func() {
			for i, l := range c.Manners() {
				name, does := t.Careful, func() string { return t.CarefulSub }
				switch l {
				case desk.Normal:
					name, does = t.Normal, func() string { return t.NormalSub(number(l, 10)) }
				case desk.Casual:
					name, does = t.Casual, func() string { return t.CasualSub(number(l, 20)) }
				case desk.Sparing:
					name, does = t.Sparing, func() string { return t.SparingSub(number(l, 10)) }
				}
				if i > 0 {
					line()
				}
				ui.Column().Style(s.Padding(11, 14), s.Gap(3)).Children(func() {
					ui.Radio(v, l, name).Disabled(m.locked).OnChange(func() {
						m.Do(desk.Action{Do: desk.ChatLevel, ID: c.ID, App: c.App, Text: string(l)})
					})
					ui.Text(does).Style(small, s.Padding(0, 0, 0, 24))
				})
			}
		}).Label(t.Title(c.Name)).Style(s.Gap(0))
	})
}

// shareOf is how much an AI said in a group today, empty where nobody counted.
func (m *Model) shareOf(c desk.Chat) string {
	if c.Share == nil || c.Share.All == 0 {
		return ""
	}
	return m.T.Tune.Share(c.Share.AI, c.Share.All)
}

// muchSaid is the hint below a group where an AI says a lot. A press leads to
// the levels. Who has chosen to say little needs none.
func (m *Model) muchSaid(c desk.Chat, now func() desk.Chat, inset float32) {
	ui.Show(func() bool {
		x := now()
		return x.Share != nil && x.Share.Much && x.Sparing != nil && !*x.Sparing && !m.locked.Get()
	}, func() {
		ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Padding(0, 0, 0, inset)).Children(func() {
			ui.Text(func() string { return m.T.Tune.Much }).Style(small, s.TextColor(amber), s.Grow(1), s.Basis(0), s.MinWidth(0), s.MaxLines(2))
			button(m.T.Tune.Change, nil, plain, func() { x := ui.Untrack(now); m.tuning.Set(&x) }).Label(m.T.Tune.Change+" "+c.Name).Style(s.Height(24), s.Padding(0, 9))
		})
	})
}
