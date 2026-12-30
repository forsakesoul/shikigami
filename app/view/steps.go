package view

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// stepped is the window that leads through connecting a chat app one step at a
// time, or lets go of it.
type stepped struct {
	app   desk.App
	place desk.Place
	on    bool // it is connected
	had   bool // it was, and the sign-in ended
	over  bool // nothing is left to stop
}

// stepEvery is how often a step is asked for that waits for something outside
// this window.
var stepEvery = 2 * time.Second

func (m *Model) stepDialog() {
	ui.DialogFor(m.steps, func(j *stepped, panel ui.Element) {
		t := m.T.Apps.Steps
		title := t.Title(m.appName(j.app))
		if j.on {
			title = m.appName(j.app)
		}
		panel.Label(title).Style(s.Width(480), s.Padding(24), s.Gap(10), s.Radius(14))
		ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.LineHeight(1.45))
		now, wrong, busy := ui.NewSignalFunc(desk.Joined{}, nil), ui.NewSignal(""), ui.NewSignal(false)
		shut := func() { m.steps.Set(nil) }
		// What is typed goes from the fields to the service and nowhere else.
		var ask func(field, key string)
		got := func(x desk.Joined, err error) {
			if m.steps.Peek() != j {
				return // it was closed meanwhile
			}
			busy.Set(false)
			if err != nil {
				x = desk.Joined{Next: "again", Text: m.words(err)}
			}
			if x.Done {
				j.over = true
				shut()
				m.say(ui.Toast{Title: x.Text})
				return
			}
			wrong.Set(x.Wrong)
			now.Set(x)
			if x.Next == "scan" || x.Next == "wait" {
				time.AfterFunc(stepEvery, func() {
					m.post(func() {
						if m.steps.Peek() == j && now.Peek().Next == x.Next {
							ask(x.Next, "")
						}
					})
				})
			}
		}
		ask = func(field, key string) {
			if busy.Peek() {
				return
			}
			busy.Set(true)
			go func() {
				x, err := m.svc.Join(context.Background(), j.app, field, key)
				m.post(func() { got(x, err) })
			}()
		}
		cut := func() {
			button(t.Cut, nil, danger, func() {
				if busy.Peek() {
					return
				}
				busy.Set(true)
				go func() {
					x, err := m.svc.Part(context.Background(), j.app)
					m.post(func() { got(x, err) })
				}()
			}).Disabled(busy)
			ui.Box().Style(s.Grow(1))
		}
		row := func(fn func()) {
			ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(12, 0, 0, 0)).Children(fn)
		}
		trouble := func() {
			ui.Show(func() bool { return wrong.Get() != "" }, func() { ui.Text(wrong).Style(small, s.TextColor(red)) })
		}
		if j.on {
			ui.Text(j.place.About).Style(normal)
			ui.DynamicOn(func() string { return now.Get().Text }, func(x string) { // it could not be let go of
				if x != "" {
					ui.Text(x).Style(small, s.TextColor(red))
				}
			})
			row(func() {
				cut()
				button(t.Close, nil, primary, shut).Focus()
			})
			return
		}
		// A step that comes back only with something wrong keeps what was typed.
		ui.DynamicOn(func() string {
			x := now.Get()
			x.Wrong = ""
			link := ""
			if x.Link != nil {
				link = x.Link.URL + x.Link.Label
			}
			return fmt.Sprintln(x.Next, x.Text, x.QR, x.Ask, link)
		}, func(string) {
			x := now.Peek()
			if x.Next == "" || (x.Next == "scan" && x.QR == "") || x.Next == "wait" {
				ui.Row().Style(s.Gap(10), s.Align(s.Center), s.Margin(8, 0)).Children(func() {
					ui.Spinner().Style(s.Width(16), s.Height(16), s.NoShrink(true))
					ui.Text(x.Text).Style(normal, s.Grow(1), s.MinWidth(0))
				})
				row(func() { button(m.T.Cancel, nil, plain, shut).Focus() })
				return
			}
			ui.Text(x.Text).Style(normal)
			if x.Link != nil && strings.HasPrefix(x.Link.URL, "https://") {
				ui.Row().Children(func() {
					button(x.Link.Label, icons.ExternalLink, plain, func() { _ = mygo.Shell.OpenExternal(x.Link.URL) })
				})
			}
			if x.Next == "scan" {
				ui.Row().Style(s.Justify(s.Center)).Children(func() { code(x.QR, 232) })
				trouble()
				row(func() { button(m.T.Cancel, nil, plain, shut).Focus() })
				return
			}
			fields := make([]*ui.Signal[string], len(x.Ask))
			empty := func(of func(*ui.Signal[string]) string) bool {
				some := false
				for _, f := range fields {
					some = strings.TrimSpace(of(f)) == "" || some
				}
				return some
			}
			send := func() {
				if empty((*ui.Signal[string]).Peek) {
					return
				}
				keys := make([]string, len(fields))
				for i, f := range fields {
					keys[i] = f.Peek()
				}
				ask(x.Next, strings.Join(keys, "\n"))
			}
			for i, f := range x.Ask {
				fields[i] = ui.NewSignal("")
				in := ui.TextInput(fields[i]).Password(f.Secret).Placeholder(f.Label).OnSubmit(send).Label(f.Label).Style(s.Width(s.Fill), s.Height(34), s.FontSize(13))
				if i == 0 {
					in.Focus()
				}
			}
			trouble()
			row(func() {
				if j.had {
					cut()
				}
				no := button(m.T.Cancel, nil, plain, shut)
				label := t.Agree
				switch {
				case x.Next == "again":
					label = t.Again
				case len(x.Ask) > 0:
					label = t.Next
				default:
					no.Focus() // Return agrees to nothing
				}
				button(label, nil, primary, send).Disabled(func() bool { return empty((*ui.Signal[string]).Get) || busy.Get() })
			})
		})
		ask("start", "")
	})
	// However it was closed, what was begun for it ends.
	ui.Watch(m.steps.Get, func(_, was *stepped) {
		if was != nil && !was.on && !was.over {
			go func() { _, _ = m.svc.Join(context.Background(), was.app, "stop", "") }()
		}
	})
}
