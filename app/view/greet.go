package view

import (
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// greeted are the New Year greetings, or the others.
func greeted(list []desk.Wait, yes bool) []desk.Wait {
	return slices.DeleteFunc(slices.Clone(list), func(w desk.Wait) bool { return (w.Greeting != nil && w.Idle == "") != yes })
}

// greetTick is whether an answer to this greeting is wanted. One that was sent to
// many gets none unless the user ticks it. A later one starts anew.
func (m *Model) greetTick(w desk.Wait) *ui.Signal[bool] {
	k := string(w.App) + w.Account + w.ID + w.At.String()
	if m.ticks == nil {
		m.ticks = map[string]*ui.Signal[bool]{}
	}
	if m.ticks[k] == nil {
		m.ticks[k] = ui.NewSignal(!w.Greeting.Mass)
	}
	return m.ticks[k]
}

// greetings are answered together: drafts for all of them, each to be changed,
// and one click sends them.
func (m *Model) greetings() {
	t := m.T.Greet
	all := func() []desk.Wait { return greeted(m.snap.Get().Waiting, true) }
	// blank have no draft yet, ready have one that was on the screen.
	some := func(state string) (out []desk.Greet) {
		for _, w := range all() {
			a := w.Answer
			if w.Shut || !m.greetTick(w).Get() {
				continue
			}
			switch {
			case state == "blank" && a == nil:
				out = append(out, desk.Greet{ID: w.ID, App: w.App})
			case state == "ready" && a != nil && a.State == "draft" && a.Trouble != "unsure":
				if text := strings.TrimSpace(m.answer(a.ID).Get()); text != "" {
					out = append(out, desk.Greet{ID: w.ID, App: w.App, Text: text})
				}
			}
		}
		return out
	}
	do := func(v desk.Verb, state string) func() {
		return func() {
			m.Do(desk.Action{Do: v, Text: desk.GreetList(ui.Untrack(func() []desk.Greet { return some(state) }))})
		}
	}
	count := func(state string) func() int {
		return func() int {
			if state == "ready" && !m.greetOpen.Get() {
				return 0
			}
			return len(some(state))
		}
	}
	ui.Show(func() bool { return len(all()) > 0 || m.snap.Get().Greetings != nil }, func() {
		ui.Column().Style(card).Children(func() {
			ui.Row().Style(row, s.Wrap(true)).Children(func() {
				ui.DynamicOn(m.greetOpen.Get, func(on bool) {
					icon := icons.ChevronRight
					if on {
						icon = icons.ChevronDown
					}
					button(func() string { return t.Title(len(all())) }, icon, bare, func() { m.greetOpen.Set(!on) })
				})
				ui.Spacer()
				ui.DynamicOn(count("blank"), func(n int) {
					if n > 0 {
						button(t.Write(n), nil, plain, func() { m.greetOpen.Set(true); do(desk.GreetWrite, "blank")() }).Disabled(m.locked)
					}
				})
				ui.DynamicOn(count("ready"), func(n int) {
					if n > 0 { // not before the user could read them
						button(t.Send(n), icons.Send, primary, do(desk.GreetSend, "ready")).Disabled(m.locked)
					}
				})
			})
			ui.DynamicOn(func() *desk.Line { return m.snap.Get().Greetings }, func(x *desk.Line) {
				if x == nil {
					return
				}
				line()
				ui.Row().Style(row, s.Wrap(true)).Children(func() {
					soon := func() bool { return m.now.Get().Before(x.Soon) }
					ui.Text(func() string {
						if soon() {
							return t.Soon(x.Left)
						}
						return t.Left(x.Left, x.By.Local().Format("15:04"))
					}).Style(normal, s.Grow(1), s.MinWidth(0))
					button(t.Stop, nil, plain, func() { m.Do(desk.Action{Do: desk.GreetStop}) }).Disabled(m.locked)
				})
			})
			ui.Show(m.greetOpen.Get, func() {
				line()
				ui.Text(t.Why).Style(small, s.Padding(8, 14, 0, 14))
				ui.For(all, waitKey, func(w desk.Wait) {
					between(func() bool { l := all(); return len(l) == 0 || waitKey(l[0]) == waitKey(w) })
					ui.Row().Style(s.Align(s.Start)).Children(func() {
						ui.Box().Style(s.Padding(14, 0, 0, 14), s.NoShrink(true)).Children(func() {
							ui.Checkbox(m.greetTick(w), "").Label(t.Tick + " " + w.Name).Disabled(func() bool { return w.Answer != nil && w.Answer.State != "draft" })
						})
						ui.Box().Style(s.Grow(1), s.MinWidth(0)).Children(func() { m.waitRow(w, false) })
					})
				})
			})
		})
	})
}

// draftFor has the AI write an answer there, to a greeting by its own rules.
func (m *Model) draftFor(w desk.Wait) func() {
	if w.Greeting != nil && w.Idle == "" {
		return func() {
			m.Do(desk.Action{Do: desk.GreetWrite, Text: desk.GreetList([]desk.Greet{{ID: w.ID, App: w.App}})})
		}
	}
	return m.about(desk.Chat{ID: w.ID, App: w.App, Account: w.Account, Name: w.Name, Scope: w.Scope, Who: w.Peer}, desk.WriteFor)
}

// greetNote is what the user should know before an answer goes out.
func (m *Model) greetNote(w desk.Wait) string {
	if w.Greeting == nil || w.Idle != "" {
		return ""
	}
	t := m.T.Greet
	var out []string
	if w.Greeting.Mass {
		out = append(out, t.Mass)
	}
	if w.Greeting.Unnamed {
		out = append(out, t.Unnamed)
	}
	if w.Answer != nil && w.Answer.Alike {
		out = append(out, t.Alike)
	}
	return dotted(out...)
}
