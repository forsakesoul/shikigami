package view

import (
	"cmp"
	"context"
	"fmt"
	"regexp"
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
	on    bool   // it is connected
	had   bool   // it was, and the sign-in ended
	over  bool   // nothing is left to stop
	went  bool   // the user opened a page from here
	first string // the step to begin with, where it is another
	then  func() // once it is done
}

// connect opens the window for a chat app.
func (m *Model) connect(app desk.App) {
	go func() {
		p, err := m.svc.Where(context.Background(), app)
		m.post(func() {
			if err != nil {
				m.fail(err)
				return
			}
			c := find(m.snap.Peek().Apps, func(c desk.Connection) bool { return c.App == app })
			if x := m.snap.Peek().Front; app == desk.FrontBot && x != nil {
				c.Connected = x.Connected
			}
			m.steps.Set(&stepped{app: app, place: p, on: c.Connected && c.State != "signin", had: c.Connected})
		})
	}()
}

// The steps that sign in to Lark, and those that ask it for the calendar only.
const (
	signIn        = "start"
	readCalendar  = "calendar"
	writeCalendar = "calendar-write"
)

// larkButton is what helps where the calendar in Lark is out of reach. It is
// signed in to on the Mac.
func (m *Model) larkButton(why, step string, then func()) {
	if m.afar() {
		return
	}
	// The chats may work all the same, so it goes by what the calendar said.
	open := func(first string) func() {
		return func() { m.steps.Set(&stepped{app: desk.Lark, first: first, then: then}) }
	}
	switch why {
	case "signin":
		button(m.T.Apps.SignIn, nil, plain, open(signIn)).Label(m.T.Apps.SignIn + " " + m.T.Net.Apps[string(desk.Lark)]).Disabled(m.locked)
	case "scope":
		button(m.T.Agenda.Grant, nil, plain, open(step)).Disabled(m.locked)
	}
}

// opens tells whether a step may open this: a page, or the app of Slack.
func opens(l *desk.Link) bool {
	return l != nil && (strings.HasPrefix(l.URL, "https://") || l.URL == "slack://open")
}

// openPage, watchCopy and readCopy are replaced in tests.
var (
	openPage  = func(url string) { _ = mygo.Shell.OpenExternal(url) }
	watchCopy = func(fn func()) (off func()) { return mygo.Clipboard.OnChanged(fn) }
	readCopy  = func() string { return mygo.Clipboard.ReadText() }
)

// copied finds the field that a copied text belongs in, and what goes there.
// Anything else is let go of at once.
func copied(ask []desk.Blank, text string) (int, string) {
	if text = strings.TrimSpace(text); text == "" || len(text) > 200 {
		return -1, ""
	}
	for i, f := range ask {
		if f.Like == "" {
			continue
		}
		if like, err := regexp.Compile("^(?:" + f.Like + ")$"); err == nil && like.MatchString(text) {
			return i, text
		}
	}
	return -1, ""
}

// stepEvery is how often a step is asked for that waits for something outside
// this window.
var stepEvery = 2 * time.Second

// watchFor is how long the clipboard is looked at. Going to the page again
// begins anew.
var watchFor = 5 * time.Minute

func (m *Model) stepDialog() {
	ui.DialogFor(m.steps, func(j *stepped, panel ui.Element) {
		t := m.T.Apps.Steps
		title := t.Title(m.appName(j.app))
		switch {
		case j.app == desk.MailApp:
			title = m.T.Round.Connect
		case j.on:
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
				x = desk.Joined{Next: "again", Text: m.explained(err)}
			}
			if x.Done {
				j.over = true
				shut()
				m.say(ui.Toast{Title: x.Text})
				if j.then != nil {
					j.then()
				}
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
				if err != nil {
					err = untyped(err, strings.Fields(key))
				}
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
				if more := j.place.More; more != nil {
					button(more.Label, nil, plain, func() { m.steps.Set(&stepped{app: j.app, place: j.place, first: more.Next}) })
				}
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
				link = x.Link.URL + x.Link.Label + x.Link.Copy + x.Link.Next
			}
			also := ""
			if x.Also != nil {
				also = x.Also.Next + x.Also.Label
			}
			return fmt.Sprintln(x.Next, x.Text, x.QR, x.Ask, link, x.Button, also, x.Pick)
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
			// The page is what comes first, and the one button until it was opened.
			linked := opens(x.Link)
			seen, watched := ui.NewSignal(!linked || len(x.Ask) > 0 && j.went), ui.NewSignal(false)
			fields := make([]*ui.Signal[string], len(x.Ask))
			var send func()
			off := func() {}
			ui.OnCleanup(func() { off() })
			watch := func() {
				all := 0
				for _, f := range x.Ask {
					if f.Like != "" {
						all++
					}
				}
				if all == 0 || watched.Peek() {
					return
				}
				watched.Set(true)
				// It goes on by itself once all of them came anew: half of a pair that
				// was wrong is not tried again.
				came := map[int]bool{}
				var end func()
				late := time.AfterFunc(watchFor, func() { m.post(func() { end() }) })
				stop := watchCopy(func() {
					if m.steps.Peek() != j {
						return
					}
					i, text := copied(x.Ask, readCopy())
					if i < 0 {
						return
					}
					fields[i].Set(text)
					if came[i] = true; len(came) == all {
						clear(came)
						send()
					}
				})
				off = func() { late.Stop(); stop(); end = func() {} }
				end = func() { off(); watched.Set(false) }
			}
			visit := func() {
				j.went = true
				seen.Set(true)
				if x.Link.Copy != "" {
					clip(x.Link.Copy)
				}
				watch()
				if x.Link.Next != "" {
					ask(x.Link.Next, "")
					return
				}
				openPage(x.Link.URL)
			}
			if linked && x.Next != "scan" {
				ui.Show(seen, func() {
					ui.Row().Children(func() { button(x.Link.Label, icons.ExternalLink, plain, visit) })
				})
			}
			if x.Next == "scan" {
				ui.Row().Style(s.Justify(s.Center)).Children(func() { code(x.QR, 232) })
				trouble()
				row(func() {
					button(m.T.Cancel, nil, plain, shut).Focus()
					if linked { // the same page, for whoever has no phone at hand
						button(x.Link.Label, icons.ExternalLink, primary, visit)
					}
				})
				return
			}
			empty := func(of func(*ui.Signal[string]) string) bool {
				some := false
				for _, f := range fields {
					some = strings.TrimSpace(of(f)) == "" || some
				}
				return some
			}
			send = func() {
				if empty((*ui.Signal[string]).Peek) {
					return
				}
				keys := make([]string, len(fields))
				for i, f := range fields {
					keys[i] = f.Peek()
				}
				ask(x.Next, strings.Join(keys, "\n"))
			}
			for _, p := range x.Pick {
				name, from, _ := strings.Cut(p.Label, "\n")
				ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
					glyph(icons.Mail, toneQuiet, 32)
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Text(name).Style(strong, oneLine)
						ui.Text(from).Style(small, oneLine)
					})
					button(m.T.Apps.Connect, nil, plain, func() { ask(x.Next, p.Next) }).Label(m.T.Apps.Connect + " " + name).Disabled(busy)
				})
			}
			for i, f := range x.Ask {
				fields[i] = ui.NewSignal("")
				in := ui.TextInput(fields[i]).Password(f.Secret).Placeholder(f.Label).OnSubmit(send).Label(f.Label).Style(s.Width(s.Fill), s.Height(34), s.FontSize(13))
				if i == 0 {
					in.Focus()
				}
			}
			ui.Show(watched, func() { ui.Text(t.Watching).Style(small) })
			trouble()
			if j.went {
				watch()
			}
			row(func() {
				if j.had {
					cut()
				}
				if also := x.Also; also != nil {
					button(also.Label, nil, bare, func() { ask(also.Next, "") }).Disabled(busy)
					ui.Box().Style(s.Grow(1))
				}
				no := button(m.T.Cancel, nil, plain, shut)
				label := t.Agree
				switch {
				case x.Button != "":
					label = x.Button
				case x.Next == "again":
					label = t.Again
				case len(x.Ask) > 0:
					label = t.Next
				case linked:
					label = t.Next
				default:
					no.Focus() // Return agrees to nothing
				}
				ready := func() bool { return !empty((*ui.Signal[string]).Get) }
				ui.DynamicOn(func() bool { return seen.Get() || len(fields) > 0 && ready() }, func(on bool) {
					if !on {
						button(x.Link.Label, icons.ExternalLink, primary, visit)
						return
					}
					button(label, nil, primary, send).Disabled(func() bool { return !ready() || busy.Get() })
				})
			})
		})
		ask(cmp.Or(j.first, "start"), "")
	})
	// However it was closed, what was begun for it ends.
	ui.Watch(m.steps.Get, func(_, was *stepped) {
		if was != nil && !was.on && !was.over {
			go func() { _, _ = m.svc.Join(context.Background(), was.app, "stop", "") }()
		}
	})
}
