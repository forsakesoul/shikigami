package view

import (
	"cmp"
	"context"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// study is the switch for reading the direct chat with somebody.
func (w *webbing) study(now func() desk.Side) {
	x := ui.Untrack(now)
	w.toggle(w.T.Net.Study(w.T.Net.Apps[x.App])+" "+x.Name, func() bool { l := now().Learn; return l != nil && l.On }, func(on bool) {
		text := "off"
		if on {
			text = "on"
		}
		a := desk.Action{Do: desk.NoteLearn, ID: x.Key, Text: text}
		if on {
			w.learnWith(a)
		} else {
			w.note(a)
		}
	})
}

// sources is where the notes about people come from, and what of it is on.
func (w *webbing) sources() {
	t, m := w.T.Net, w.Model
	section(t.From, func() {
		setting(t.YouSaid, t.YouSaidSub, func() {})
		line()
		m.learnSetting()
		line()
		setting(t.Book, t.BookSub, func() {})
		ui.For(m.learnApps, func(a desk.App) desk.App { return a }, func(a desk.App) {
			ui.Column().Children(func() {
				line()
				if a == desk.WeChat {
					w.sweep()
					w.findFriend(a)
					return
				}
				setting(t.Study(t.Apps[string(a)]), func() string {
					switch {
					case len(w.studied(a)) == 0:
					case m.held(a):
						return m.heldText()
					case m.snap.Get().Learning.Waits[a] != "":
						return m.T.Learn.Unread(t.Apps[string(a)])
					}
					return t.WeChatSub
				}, func() { ui.Show(func() bool { return len(w.studied(a)) > 0 && m.held(a) }, m.goOnButton) })
				ui.For(func() []string { return w.studied(a) }, func(k string) string { return k }, func(key string) {
					now := func() desk.Side {
						return find(w.web().People, func(k desk.Known) bool { return k.Side(key).Key != "" }).Side(key)
					}
					w.friend(key, func() string { return now().Name }, func() string {
						if l := now().Learn; l != nil && !l.Last.IsZero() {
							return m.T.Learned(m.ago(l.Last)())
						}
						return t.Never
					}, func() { w.study(now) })
				})
				w.findFriend(a)
			})
		})
		ui.Show(func() bool { return len(m.site().Accounts) > 0 }, func() {
			line()
			setting(t.FansFrom, t.FansSub, func() {})
		})
	})
}

// sweep is the learning from all of WeChat: a button until the user agreed, then
// how far it is. Whom it found is on the list, and not named here one by one.
func (w *webbing) sweep() {
	t, m := w.T.Net, w.Model
	at := func() *desk.Sweep { return w.web().Sweep }
	setting(t.Study(t.Apps[string(desk.WeChat)]), func() string {
		x := at()
		switch {
		case x == nil:
			return t.AllSub
		case !x.On:
			return t.AllOff
		case x.Why == "paused":
			return m.heldText()
		case len(x.Counted) == 2 && x.Counted[1] == 0:
			return cmp.Or(m.T.Learn.Waits[x.Why], m.T.LearnSoon)
		case len(x.Counted) == 2:
			return dotted(t.AllCount(x.Counted[0], x.Counted[1]), m.T.Learn.Waits[x.Why])
		}
		since, _ := time.Parse(time.DateOnly, x.Since)
		return dotted(t.AllDone(x.Learned, x.People, x.None, since), m.T.Learn.Waits[x.Why])
	}, func() {
		ui.Show(func() bool { return at() == nil }, func() {
			button(t.AllOnce, nil, plain, func() { m.Do(desk.Action{Do: desk.LearnAll, App: desk.WeChat}) }).Disabled(m.locked)
		})
		ui.Show(func() bool { return at() != nil }, func() {
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				ui.Show(func() bool { x := at(); return x != nil && x.Why == "paused" }, m.goOnButton)
				ui.Show(func() bool { x := at(); return x != nil && x.On && x.Learned > 0 }, func() {
					button(t.AllWho, nil, plain, func() { w.peopleTab.Set(1) })
				})
				ui.Show(func() bool { x := at(); return x != nil && !x.On }, func() {
					button(m.T.Forget, nil, danger, func() { m.Do(desk.Action{Do: desk.ForgetAll, App: desk.WeChat}) }).Disabled(m.locked)
				})
				m.toggle(t.Study(t.Apps[string(desk.WeChat)]), func() bool { x := at(); return x != nil && x.On }, m.pair(desk.LearnAll, desk.StopAll, desk.WeChat))
			})
		})
	})
}

// learnApps are the chat apps beside Lark in which somebody can be named to be
// learned from: those that are connected, and those where a chat is read.
func (m *Model) learnApps() (out []desk.App) {
	x := m.snap.Get()
	for _, a := range desk.Apps {
		on := a == desk.WeChat && x.WeChatReady
		for _, c := range x.Apps {
			on = on || (a != desk.WeChat && c.App == a && c.Connected)
		}
		for _, k := range m.web().People {
			for _, s := range k.Sides {
				on = on || (s.App == string(a) && s.Learn != nil && (a == desk.WeChat || s.Learn.On))
			}
		}
		if a != desk.Lark && on {
			out = append(out, a)
		}
	}
	return out
}

// studied are the keys of those whose chat in that app is read.
func (m *Model) studied(a desk.App) (out []string) {
	for _, k := range m.web().People {
		for _, x := range k.Sides {
			if x.App == string(a) && x.Learn != nil && x.Learn.On {
				out = append(out, x.Key)
			}
		}
	}
	return out
}

// friend is a row under the heading of its app.
func (w *webbing) friend(key string, name, about func() string, control func()) {
	line()
	ui.Row().Style(row, s.Padding(10, 16, 10, 32)).Children(func() {
		w.portrait(key, ui.Untrack(name), false, 26)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(name).Style(strong, oneLine)
			ui.Text(about).Style(small, oneLine)
		})
		control()
	})
}

// findFriend is where somebody in that app is looked for by name and named to be
// read. Nobody is read before that.
func (w *webbing) findFriend(a desk.App) {
	t, query := w.T.Net, ui.NewSignal("")
	got := ui.NewSignalFunc([]desk.Contact(nil), nil)
	stop := func() {}
	ui.Watch(query.Get, func(q, _ string) {
		stop()
		var ctx context.Context
		ctx, stop = context.WithCancel(context.Background())
		if q = strings.TrimSpace(q); q == "" {
			got.Set(nil)
			return
		}
		go func() {
			if !typed(ctx, q) {
				return
			}
			p, err := w.svc.Find(ctx, a, desk.Person, q)
			w.post(func() {
				if ctx.Err() != nil {
					return
				}
				if err != nil {
					w.fail(err)
					return
				}
				var out []desk.Contact
				for _, c := range p.Items {
					if len(out) < 6 {
						out = append(out, desk.Contact{ID: cmp.Or(c.Who, string(a)+":"+c.ID), Name: c.Name, App: a})
					}
				}
				got.Set(out)
			})
		}()
	})
	line()
	ui.Row().Style(row, s.Padding(10, 16, 10, 32)).Children(func() {
		ui.SearchField(query).Placeholder(t.FindFriend(t.Apps[string(a)])).Label(t.FindFriend(t.Apps[string(a)])).Style(s.Grow(1), s.Height(32))
	})
	// Whoever is known already is offered at once, the others as they are found.
	of := func() (out []desk.Contact) {
		q, seen := strings.TrimSpace(query.Get()), map[string]bool{}
		for _, k := range w.studied(a) {
			seen[k] = true
		}
		put := func(key, name string) {
			if !seen[key] && len(out) < 6 {
				seen[key] = true
				out = append(out, desk.Contact{ID: key, Name: name, App: a})
			}
		}
		for _, k := range w.web().People {
			for _, x := range k.Sides {
				if x.App == string(a) && x.Learn != nil && !x.Learn.On && (matches(x.Name, q) || matches(k.Name, q)) {
					put(x.Key, x.Name)
				}
			}
		}
		for _, c := range got.Get() {
			put(c.ID, c.Name)
		}
		return out
	}
	ui.For(of, func(c desk.Contact) string { return c.ID }, func(c desk.Contact) {
		w.friend(c.ID, func() string { return c.Name }, func() string { return t.Never }, func() {
			button(t.LearnThem, nil, plain, func() {
				w.learnWith(desk.Action{Do: desk.NoteLearn, ID: c.ID, Name: c.Name, Text: "on"})
			}).Label(t.LearnThem + " " + c.Name).Disabled(w.locked)
		})
	})
}
