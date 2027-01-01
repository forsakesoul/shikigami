package view

import (
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const remindersTool = "reminders-use"

var todoLevels = []string{"auto", "list", "off"}

func (m *Model) todos() desk.Todos {
	if x := m.snap.Get().Todos; x != nil {
		return *x
	}
	return desk.Todos{}
}

// todo is the page of what others want the user to do. What the sessions want
// decided is on the Overview, and the page says so.
func (m *Model) todo() {
	t := m.T.Todos
	m.column(t.Title, nil)
	some := func(is func(desk.Todo) bool) func() []desk.Todo {
		return func() []desk.Todo {
			return slices.DeleteFunc(slices.Clone(m.todos().Items), func(x desk.Todo) bool { return !is(x) })
		}
	}
	part := func(title string, of func() []desk.Todo) {
		ui.Show(func() bool { return len(of()) > 0 }, func() {
			section(func() string { return dotted(title, itoa(len(of()))) }, func() { rows(of, m.duty) })
		})
	}
	m.sheet(func() {
		ui.Column().Style(card).Children(func() {
			setting(t.Switch, m.todoSub, func() {
				m.options(t.Switch, func() int {
					if i := slices.Index(todoLevels, m.todos().Level); i >= 0 {
						return i
					}
					return 2
				}, func(i int) { m.Do(desk.Action{Do: desk.TodoLevel, Text: todoLevels[i]}) }, t.Levels[:]...)
			})
			ui.DynamicOn(func() string {
				if x := m.todos(); x.Level != "off" {
					return x.Reminders
				}
				return ""
			}, m.toReminders)
		})
		part(t.Yours, some(func(x desk.Todo) bool { return !x.Done && x.Held == "" }))
		part(t.Pick, some(func(x desk.Todo) bool { return !x.Done && x.Held != "" }))
		part(t.Done, some(func(x desk.Todo) bool { return x.Done }))
		ui.Show(func() bool { x := m.todos(); return x.Level != "off" && len(x.Items) == 0 }, func() {
			ui.Column().Style(card).Children(func() {
				ui.Row().Style(row).Children(func() {
					glyph(icons.Check, toneGood, 32)
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Text(t.None).Style(strong)
						ui.Text(t.NoneSub).Style(small)
					})
				})
			})
		})
	})
}

func (m *Model) todoSub() string {
	t, x := m.T.Todos, m.todos()
	switch {
	case x.Level != "auto" && x.Level != "list":
		return t.SwitchSub
	case x.Stuck:
		return t.Stuck
	case x.Looked.IsZero():
		return t.Starts
	}
	return t.Looked(m.ago(x.Looked)())
}

// toReminders says whether they are in Apple Reminders too, and has the one
// step that is missing.
func (m *Model) toReminders(how string) {
	t := m.T.Todos
	sub, ok := t.Reminders[how]
	if !ok {
		return
	}
	line()
	setting(t.Phone, func() string {
		if how == "ok" {
			return t.InList(m.todos().List)
		}
		return sub
	}, func() {
		switch how {
		case "none":
			button(t.Get, nil, plain, func() {
				m.jump(func() { m.leadTo(pageTools); m.toolOn.Set(remindersTool) })
			})
		case "access":
			button(t.Allow, nil, primary, m.press(desk.TodoAllow, "", "")).Disabled(m.locked)
		}
	})
}

// duty is one of them.
func (m *Model) duty(x desk.Todo) {
	t := m.T.Todos
	ink, icon := toneAccent, icons.Mail
	if x.Recording != "" {
		icon = icons.Mic
	}
	switch {
	case x.Done:
		ink, icon = toneGood, icons.Check
	case x.Held == "careful":
		ink, icon = toneWait, icons.CircleAlert
	case x.Held != "":
		ink = toneQuiet
	}
	reads := func() bool { o := m.todos().Open; return o != nil && o.ID == x.ID }
	press := func(label string, icon *ui.SVG, k look, do desk.Verb) {
		button(label, icon, k, m.press(do, x.ID, x.Title)).Label(label + " " + x.Title).Disabled(m.locked)
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		glyph(icon, ink, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
			ui.Row().Style(s.Gap(8), s.Wrap(true), s.Align(s.Center)).Children(func() {
				ui.Text(x.Title).Style(strong, s.MinWidth(0))
				if day, err := time.Parse(time.DateOnly, x.Due); err == nil && !x.Done {
					ui.Text(m.T.Round.Due(day)).Style(small, s.TextColor(amber), s.NoWrap(true), s.NoShrink(true))
				}
				if x.Seems {
					pill(t.Seems, toneWait)
				}
			})
			ui.Text(func() string { return dotted(x.Who, x.Where, m.ago(x.At)()) }).Style(small, oneLine)
			if why := t.Why(x.Held, x.Wants); why != "" {
				ui.Text(why).Style(small, s.TextColor(amber))
			}
			if x.Ended != nil {
				ui.Text(func() string { return dotted(t.EndedBy(x.Ended.By, x.Ended.Why), m.ago(x.Ended.At)()) }).Style(small)
			}
			ui.Row().Style(s.Gap(8), s.Wrap(true), s.Margin(6, 0, 0, 0)).Children(func() {
				switch {
				case x.Done:
					press(t.Undone, icons.RotateCcw, plain, desk.TodoUndone)
				case x.Held != "":
					press(t.Keep, icons.Plus, plain, desk.TodoKeep)
				default:
					press(t.Finish, icons.Check, plain, desk.TodoDone)
				}
				if x.CanOpen {
					button(func() string {
						if reads() {
							return m.T.Round.Shut
						}
						return m.T.Round.Look
					}, icons.Mail, plain, func() {
						do := desk.TodoOpen
						if ui.Untrack(reads) {
							do = desk.TodoShut
						}
						m.press(do, x.ID, x.Title)()
					}).Expanded(reads).Label(m.T.Round.Look + " " + x.Title).Disabled(m.locked)
				}
				if x.Recording != "" {
					button(m.T.Rec.Open, icons.Mic, plain, func() { m.openHit(desk.Hit{Kind: "recording", Ref: x.Recording, Title: x.Where}) }).Label(m.T.Rec.Open + " " + x.Title)
				}
				if !x.Done {
					press(t.Drop, nil, bare, desk.TodoDrop)
				}
			})
			accordion(reads, func() {
				ui.Column().Style(revealDetail, s.Margin(6, 0, 0, 0), s.Padding(10, 12), s.Radius(8), s.Background(quiet)).Children(func() {
					ui.Text(func() string {
						if o := m.todos().Open; o != nil && o.Text != "" {
							return o.Text
						}
						return m.T.Round.Empty
					}).Style(normal).Selectable()
				})
			})
		})
	})
}
