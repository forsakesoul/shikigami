package view

import (
	"context"
	"strings"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// keyed is the window that connects a chat app with keys, or lets go of it.
type keyed struct {
	app   desk.App
	place desk.Place
	on    bool   // it is connected
	wide  bool   // it is to answer in channels too
	had   bool   // it was, and the sign-in ended
	left  string // what came of disconnecting it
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
			on := c.Connected && c.State != "signin"
			if p.Steps {
				m.steps.Set(&stepped{app: app, place: p, on: on, had: c.Connected})
				return
			}
			m.joins.Set(&keyed{app: app, place: p, on: on, had: c.Connected})
		})
	}()
}

func (m *Model) joinDialog() {
	t := m.T.Apps.Join
	ui.DialogFor(m.joins, func(j *keyed, panel ui.Element) {
		title := t.Title
		if j.left != "" {
			title = t.OffTitle
		} else if j.on {
			title = m.appName(j.app)
		}
		panel.Label(title).Style(s.Width(480), s.Padding(24), s.Gap(10), s.Radius(14))
		ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.LineHeight(1.45))
		// The keys live in these two and in what goes to the service, nowhere else.
		user, app, wrong, busy := ui.NewSignal(""), ui.NewSignal(""), ui.NewSignal(""), ui.NewSignal(false)
		shut := func() { user.Set(""); app.Set(""); m.joins.Set(nil) }
		open := func(url string) func() { return func() { _ = mygo.Shell.OpenExternal(url) } }
		send := func(work func(context.Context) (desk.Joined, error), then func(desk.Joined)) {
			if busy.Peek() {
				return
			}
			busy.Set(true)
			wrong.Set("")
			go func() {
				got, err := work(context.Background())
				m.post(func() {
					busy.Set(false)
					switch {
					case err != nil:
						wrong.Set(m.words(err))
					case !got.Done:
						wrong.Set(got.Text)
					default:
						user.Set("")
						app.Set("")
						then(got)
					}
				})
			}()
		}
		key := func(v *ui.Signal[string], label, about string, enter func()) {
			ui.TextInput(v).Password(true).Placeholder(label).OnSubmit(enter).Label(label).Style(s.Width(s.Fill), s.Height(34), s.FontSize(13))
			ui.Text(about).Style(small)
		}
		done := func(got desk.Joined) {
			m.joins.Set(nil)
			about := t.Connected
			if got.Text != "" {
				about = got.Text
			}
			m.say(ui.Toast{Title: about})
		}
		wide := ui.NewSignal(j.wide)
		connect := func() {
			field := "user"
			if wide.Peek() {
				field = "wide"
			}
			u, a := strings.TrimSpace(user.Peek()), strings.TrimSpace(app.Peek())
			send(func(ctx context.Context) (desk.Joined, error) {
				got, err := m.svc.Join(ctx, j.app, field, u)
				if err != nil || !got.Done || a == "" {
					return got, err
				}
				return m.svc.Join(ctx, j.app, "app", a)
			}, done)
		}
		add := func() {
			a := strings.TrimSpace(app.Peek())
			if a != "" {
				send(func(ctx context.Context) (desk.Joined, error) { return m.svc.Join(ctx, j.app, "app", a) }, done)
			}
		}
		trouble := func() {
			ui.Show(func() bool { return wrong.Get() != "" }, func() {
				ui.Text(wrong).Style(small, s.TextColor(red))
			})
		}
		row := func(fn func()) {
			ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(12, 0, 0, 0)).Children(fn)
		}
		cut := func() {
			button(t.Cut, nil, danger, func() {
				send(func(ctx context.Context) (desk.Joined, error) { return m.svc.Part(ctx, j.app) }, func(got desk.Joined) {
					m.joins.Set(&keyed{app: j.app, place: j.place, left: got.Text})
				})
			}).Disabled(busy)
			ui.Box().Style(s.Grow(1))
		}
		if j.left != "" {
			ui.Text(j.left).Style(normal)
			ui.Text(t.Delete).Style(normal, s.TextColor(s.Palette.TextMuted))
			row(func() {
				button(t.DeleteIt, icons.ExternalLink, plain, open(j.place.Page))
				button(t.Close, nil, primary, shut).Focus()
			})
			return
		}
		if j.on {
			live := t.NotLive
			if j.place.Live {
				live = t.Live
			}
			ui.Text(live).Style(normal)
			if !j.place.Live {
				key(app, "App-Level Token", t.WhereApp, add)
			}
			ui.Row().Style(s.Gap(12), s.Align(s.Center), s.Margin(6, 0)).Children(func() {
				if j.place.Channels {
					ui.Text(t.InChannels).Style(normal, s.Grow(1), s.MinWidth(0))
					return
				}
				ui.Text(t.NoChannels).Style(normal, s.Grow(1), s.MinWidth(0))
				button(t.AddChannels, nil, plain, func() { m.joins.Set(&keyed{app: j.app, place: j.place, wide: true}) })
			})
			ui.Text(t.CutSub).Style(small)
			trouble()
			row(func() {
				cut()
				button(t.Close, nil, plain, shut).Focus()
				if !j.place.Live {
					button(t.Save, nil, primary, add).Disabled(func() bool { return busy.Get() || strings.TrimSpace(app.Get()) == "" })
				}
			})
			return
		}
		if j.place.Wide != "" {
			ui.Checkbox(wide, t.Channels)
		}
		ui.Row().Style(s.Gap(12), s.Align(s.Center)).Children(func() {
			ui.Text(t.Make).Style(normal, s.Grow(1), s.MinWidth(0))
			button(t.MakeIt, icons.ExternalLink, plain, func() {
				link := j.place.Link
				if wide.Peek() {
					link = j.place.Wide
				}
				open(link)()
			})
		})
		ui.Text(t.User).Style(normal)
		key(user, "User OAuth Token", t.Where, connect)
		ui.Text(t.App).Style(normal)
		key(app, "App-Level Token", t.WhereApp, connect)
		ui.Text(t.Safe).Style(small)
		trouble()
		row(func() {
			if j.had {
				cut()
			}
			button(m.T.Cancel, nil, plain, shut)
			button(m.T.Apps.Connect, nil, primary, connect).Disabled(func() bool { return busy.Get() || strings.TrimSpace(user.Get()) == "" })
		})
	})
}
