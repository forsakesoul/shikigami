package view

import (
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

func onOff(on bool) string {
	if on {
		return "on"
	}
	return "off"
}

// receive is what the service says of the reading for sessions; empty when it
// says nothing.
func (m *Model) receive() desk.Receive {
	if x := m.snap.Get().Receive; x != nil {
		return *x
	}
	return desk.Receive{}
}

// receiveSection has for each chat app whether its messages are read from login
// on, and below that X.
func (m *Model) receiveSection() {
	t := m.T.Receive
	change := func(do desk.Verb, id string) func(bool) {
		return func(on bool) { m.Do(desk.Action{Do: do, ID: id, Text: onOff(on)}) }
	}
	// While it is changed, and when that failed, the row says so.
	about := func(id string, text func() string) func() string {
		return func() string {
			switch x := m.receive(); id {
			case x.Busy:
				return t.Busy
			case x.Failed:
				return t.Failed
			}
			return text()
		}
	}
	apps := func() []desk.Receiver { return m.receive().Apps }
	ui.Show(func() bool { return len(apps()) > 0 }, func() {
		plate(func() {
			ui.Row().Style(row).Children(func() { ui.Text(t.Sub).Style(small) })
			ui.For(apps, func(r desk.Receiver) desk.App { return r.App }, func(r desk.Receiver) {
				now := func() desk.Receiver {
					return find(apps(), func(x desk.Receiver) bool { return x.App == r.App })
				}
				line()
				m.item("login "+string(r.App), func() {
					setting(m.appName(r.App), about(string(r.App), func() string {
						switch x := now(); {
						case x.Auto == "stale":
							return t.Stale
						case x.Every > 0:
							return t.Every(x.Every)
						}
						return t.Idle
					}), func() {
						m.toggle(t.Title+" "+m.appName(r.App), func() bool { return now().Auto == "on" }, change(desk.ReceiveAuto, string(r.App)))
					})
				})
			})
		})
	})
	x := func() desk.Posts {
		if p := m.receive().X; p != nil {
			return *p
		}
		return desk.Posts{}
	}
	// Until it is set up it is among the connections.
	ui.Show(func() bool { return x().Browser != "" }, func() {
		section("X", func() {
			m.item("posts", func() {
				setting(t.XTitle, about("x", func() string {
					switch p := x(); {
					case !p.On:
						return t.XOff
					case p.Stopped != "":
						return t.XStopped
					default:
						return t.XIn(p.Browser)
					}
				}), func() {
					ui.Show(func() bool { return x().Browser != "" }, func() {
						m.toggle(t.XTitle, func() bool { p := x(); return p.On && p.Stopped == "" }, change(desk.ReceiveX, "x"))
					})
				})
			})
			ui.Show(func() bool { return x().On }, func() {
				line()
				m.item("comments", func() {
					setting(t.Comments, t.CommentsSub, func() {
						m.toggle(t.Comments, func() bool { return x().Comments }, change(desk.ReceiveX, "comments"))
					})
				})
			})
		})
	})
}

// hookSection is on the page of tools: whether Claude Code and Codex remind a
// session to wait after it wrote in Lark.
func (m *Model) hookSection() {
	t := m.T.Receive
	hooks := func() []desk.Hook { return m.receive().Hooks }
	name := map[string]string{"claude": "Claude Code", "codex": "Codex"}
	ui.Show(func() bool { return len(hooks()) > 0 && m.fits(partHooks) }, func() {
		section(t.Hooks, func() {
			ui.Row().Style(row).Children(func() { ui.Text(t.HooksSub).Style(small) })
			ui.For(hooks, func(h desk.Hook) string { return h.Host }, func(h desk.Hook) {
				on := func() bool { return find(hooks(), func(x desk.Hook) bool { return x.Host == h.Host }).On }
				line()
				setting(t.HookOf(name[h.Host]), func() string {
					if on() {
						return t.HookOn
					}
					return t.HookOff
				}, func() {
					m.toggle(t.Hooks+" "+name[h.Host], on, func(to bool) { m.Do(desk.Action{Do: desk.ReceiveHook, ID: h.Host, Text: onOff(to)}) })
				})
			})
		})
	})
}
