package view

import (
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// says are the lines of a row: what it is, and under it what there is to know.
func says(title string, under ...string) {
	ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
		ui.Text(title).Style(strong)
		for _, x := range under {
			if x != "" {
				ui.Text(x).Style(small)
			}
		}
	})
}

// allows is what one permission is, and what it lets a session do.
func (m *Model) allows(x desk.Allowed) (title, about string) {
	t := m.T.Allowed
	switch x.Kind {
	case "mandate":
		return t.Mandate, x.Text
	case "reads":
		return t.Reads, t.ReadsSub
	case "same":
		return m.T.Same.Row, dotted(x.To, x.Text)
	case "site":
		if x.Text == "" {
			return m.T.SignIn.RowAll, dotted(x.To, m.T.SignIn.RowAllSub)
		}
		host, name, _ := strings.Cut(x.Text, " · ")
		return m.T.SignIn.Row(host), dotted(x.To, name)
	case "note":
		return t.Note(x.Text), t.NoteTo(x.To)
	}
	return t.Inbound, t.InboundSub
}

// allowedFor is who has it, until when, and how often it was used.
func (m *Model) allowedFor(x desk.Allowed) string {
	t, until, used := m.T.Allowed, "", ""
	if !x.Until.IsZero() {
		until = t.Until(m.dayTime(x.Until))
	}
	if x.Count > 0 {
		used = t.Used(x.Count)
	}
	by := ""
	if x.Phone != "" {
		by = m.T.Seal.By(x.Phone)
	}
	return dotted(x.Who, by, until, used)
}

// wakes is which messages wake the session that follows a chat.
func (m *Model) wakes(f desk.Following, who int) string {
	t := m.T.Allowed
	all := []string{t.Mine}
	if f.Wakes == "all" {
		all[0] = t.All[who]
	}
	if len(f.Words) > 0 && f.Wakes != "all" {
		all = append(all, t.Words(strings.Join(f.Words, ", ")))
	}
	if f.Bots != "" {
		all = append(all, t.Bots(f.Bots))
	}
	return dotted(all...)
}

// allowed is what the user agreed to and still holds, each with a way to
// take it back.
func (m *Model) allowed() {
	t, at := m.T.Allowed, m.snap.Get
	ui.Show(func() bool { return at().Allowed != nil }, func() {
		section(t.Title, func() {
			ui.For(func() []desk.Allowed { return at().Allowed }, func(x desk.Allowed) desk.Allowed { return x }, func(x desk.Allowed) {
				title, about := m.allows(x)
				ui.Row().Style(row, s.Gap(16)).Children(func() {
					says(title, about, m.allowedFor(x))
					button(t.End, nil, plain, func() { m.Do(desk.Action{Do: desk.Disallow, ID: x.ID, Tag: x.Kind}) }).
						Label(t.End + " " + title).Disabled(m.locked)
				})
				line()
			})
			ui.Row().Style(row).Children(func() {
				ui.Text(func() string {
					if len(at().Allowed) == 0 {
						return t.None
					}
					return t.Sub
				}).Style(small)
			})
		})
	})
	ui.Show(func() bool { return len(at().Plugins) > 0 }, func() {
		section(t.Plugins, func() {
			ui.For(func() []desk.Plugin { return at().Plugins }, func(x desk.Plugin) desk.Plugin { return x }, func(x desk.Plugin) {
				ui.Row().Style(row, s.Gap(16)).Children(func() {
					if x.Ready {
						says(x.Name, x.Description, x.When)
					} else {
						says(x.Name, t.Changed)
					}
					button(t.Drop, nil, plain, func() { m.Do(desk.Action{Do: desk.DropPlugin, ID: x.Name, Name: x.Name}) }).
						Label(t.Drop + " " + x.Name).Disabled(m.locked)
				})
				line()
			})
			ui.Row().Style(row).Children(func() { ui.Text(t.PluginsSub).Style(small) })
		})
	})
}

// dayTime is a day and a time.
func (m *Model) dayTime(t time.Time) string {
	return m.T.Dates.Day(t.Local()) + " " + t.Local().Format("15:04")
}

// exceptions are the colleagues whom "trust all colleagues" leaves out.
func (m *Model) exceptions() {
	t := m.T.Allowed
	of := func() []desk.Trusted { return m.snap.Get().Except }
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		ui.Column().Style(s.Padding(12, 16), s.Gap(8)).Children(func() {
			ui.Text(t.Except).Style(strong)
			ui.Row().Style(s.Wrap(true), s.Gap(8)).Children(func() {
				ui.For(of, func(x desk.Trusted) string { return x.ID }, func(x desk.Trusted) {
					ui.Row().Style(s.Gap(6), s.Height(30), s.Padding(0, 2, 0, 5), s.Radius(15), s.Background(quiet), s.NoShrink(true)).Children(func() {
						m.portrait(keyOf(desk.Contact{ID: x.ID, App: x.App}), x.Name, false, 20)
						ui.Text(x.Name).Style(s.FontSize(12), s.NoWrap(true))
						iconButton(icons.X, t.Include(x.Name), func() { m.Do(desk.Action{Do: desk.Include, ID: x.ID, App: x.App, Name: x.Name}) }).Disabled(m.locked).
							Style(s.Width(24), s.Height(24), s.Radius(12))
					})
				})
			})
			ui.Text(t.ExceptSub).Style(small)
		})
		line()
	})
}

// followRules is how a session follows a chat: what wakes it, who set that, and
// what it is told. Most of it is set by the session, or by telling one.
func (m *Model) followRules(c desk.Chat, now func() desk.Chat) {
	t, who := m.T.Allowed, 0
	if c.Scope == desk.Group {
		who = 1
	}
	shown := ui.NewSignal(false)
	at := func() desk.Following {
		if f := now().Follow; f != nil {
			return *f
		}
		return desk.Following{}
	}
	// One that is not the default says who set it, and goes back to it.
	set := func(rule string, on func() bool, title func() string, about string) {
		ui.Show(on, func() {
			line()
			ui.Column().Style(s.Padding(11, 14), s.Gap(3)).Children(func() {
				ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					ui.Text(title).Style(normal, s.Grow(1), s.MinWidth(0))
					ui.Show(func() bool { return now().Origins[rule].By != "session" }, func() {
						button(t.Plain, nil, bare, m.settle(desk.RulePlain, c.App, c.ID, rule)).Label(t.Plain + " " + ui.Untrack(title)).Disabled(m.locked)
					})
				})
				if about != "" {
					ui.Text(about).Style(small)
				}
				m.setBy(c, now, rule)
			})
		})
	}
	ui.Column().Style(s.Gap(8)).Children(func() {
		ui.Text(t.Follow[who]).Style(strong)
		ui.Column().Style(card).Children(func() {
			ui.Column().Style(s.Padding(11, 14), s.Gap(3)).Children(func() {
				ui.Text(t.Wakes).Style(small)
				ui.Text(func() string { return m.wakes(at(), who) }).Style(normal)
				ui.Text(func() string {
					if at().Keep {
						return t.Keep
					}
					return t.Week
				}).Style(small)
			})
			set("acks", func() bool { return at().Acks }, func() string { return t.Acks }, "")
			set("results", func() bool { return at().Results > 0 }, func() string { return t.Results(at().Results) }, "")
			set("trust", func() bool { return at().Trusted }, func() string { return t.Trusted }, t.TrustedSub)
			ui.Show(func() bool { return at().Wish != "" }, func() {
				line()
				ui.Column().Style(s.Padding(11, 14), s.Gap(3)).Children(func() {
					ui.Text(func() string {
						if now().Origins["wish"].By == "session" {
							return m.T.Origin.Theirs[who]
						}
						return dotted(t.Wish, t.WishSub)
					}).Style(small)
					ui.Text(func() string { return at().Wish }).Style(normal).Selectable()
					m.setBy(c, now, "wish")
				})
			})
			if ui.Untrack(at).Told == "" { // a phone does not get it
				return
			}
			line()
			ui.Column().Style(s.Padding(11, 14), s.Gap(8)).Children(func() {
				ui.Row().Style(s.Gap(12), s.Align(s.Center)).Children(func() {
					says(t.Told, t.ToldSub)
					ui.DynamicOn(shown.Get, func(open bool) {
						word := t.Show
						if open {
							word = t.Hide
						}
						button(word, nil, plain, func() { shown.Set(!open) }).Label(word + " " + t.Told)
					})
				})
				ui.Show(shown.Get, func() {
					ui.Text(func() string { return at().Told }).Style(small, s.Padding(8, 12), s.Background(quiet), s.Radius(12)).Selectable()
				})
			})
		})
	})
}
