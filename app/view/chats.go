package view

import (
	"context"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func matches(name, query string) bool {
	return strings.Contains(strings.ToLower(name), strings.ToLower(strings.TrimSpace(query)))
}

// stopped says whether a chat is covered but gets no answers now: one press
// goes on with it.
func stopped(c desk.Chat) bool {
	switch c.State {
	case desk.Held, desk.Yours:
		return true
	case desk.Stuck: // a picture holds nothing up, and a closed session is opened again instead
		return c.Reason != desk.ReasonUnread && c.Reason != desk.ReasonOffline
	}
	return false
}

// answered says whether a chat's switch is on.
func answered(c desk.Chat) bool {
	return c.ID != "" && c.State != desk.Off && !stopped(c)
}

// under is the line below a chat's name. The title of its session comes last:
// it can be long, and what does not fit is cut off.
func (m *Model) under(c desk.Chat) string {
	line := m.stands(c)
	if c.SessionName == "" {
		return line
	}
	if c.State == desk.Covered && c.Session != desk.NoSession {
		line += " · " + m.T.Sessions[c.Session]
	}
	return line + " · " + c.SessionName
}

// toSession is what a click on that line does, or empty: on a phone it only
// shows.
func (m *Model) toSession(c desk.Chat) desk.Verb {
	switch {
	case m.afar() || c.SessionName == "" || c.Session == desk.NoSession:
		return ""
	case c.Session != desk.Closed:
		return desk.OpenSession
	case m.locked.Get():
		return ""
	}
	return desk.Reopen
}

// without tells of a covered chat that has no session yet: nobody wrote since
// it was handed over, or on-call answers by itself. The user can have one all
// the same, to read what was said before and deal with it.
func (m *Model) without(c desk.Chat) bool {
	return !m.afar() && c.State == desk.Covered && !c.Followed && c.Session == desk.NoSession
}

func (m *Model) stands(c desk.Chat) string {
	t, kind := m.T, m.T.Kind(c.App, c.Scope)
	if c.Account != "" {
		kind += " · " + c.Account
	}
	switch c.State {
	case desk.Stuck:
		return kind + " · " + m.ai(t.Reasons[c.Reason])
	case desk.Yours:
		if c.Until.IsZero() {
			return kind + " · " + t.Yours
		}
		return kind + " · " + t.YoursUntil(c.Until)
	case desk.Held:
		return kind + " · " + t.OnHold
	}
	return kind
}

// typed waits until nothing more is typed: every search asks Lark and WeChat.
// It is false when something else is looked for by then.
func typed(ctx context.Context, query string) bool {
	if strings.TrimSpace(query) == "" {
		return true
	}
	select {
	case <-ctx.Done():
		return false
	case <-time.After(300 * time.Millisecond):
		return true
	}
}

// chats is one list to find a chat in and switch it on or off.
func (m *Model) chats() {
	t := m.T
	ui.DynamicOn(func() bool { return m.snap.Get().Waiting != nil }, func(tells bool) {
		tab, labels, first := m.chatTab, []string{t.Waits.Tab, t.AllTab, t.PersonTab, t.GroupTab}, 1
		if !tells {
			tab, labels, first = ui.NewSignal(0), labels[1:], 0
		}
		lists := func() { ui.Segmented(tab, labels...).Label(t.Chats) }
		if onPhone { // no room beside the title
			column(t.Chats, nil)
			ui.Row().Style(s.Padding(0, 16, 12, 16), s.NoShrink(true)).Children(lists)
		} else {
			column(t.Chats, lists)
		}
		// The finder asks every app as soon as it shows.
		ui.DynamicOn(func() bool { return tab.Get() < first }, func(waits bool) {
			sheet(func() {
				if waits {
					m.whoWaits()
				} else {
					m.finder(func() int { return max(0, tab.Get()-first) })
				}
			})
		})
	})
}

// finder is the list itself, of all, of people or of groups.
func (m *Model) finder(scope func() int) {
	t := m.T
	query := ui.NewSignal("")
	found, searching := ui.NewSignalFunc([]desk.Chat(nil), nil), ui.NewSignal(0)
	// Somebody may be found by a name that does not show, such as their
	// English one.
	other := func(c desk.Chat) bool {
		q := strings.ToLower(strings.TrimSpace(query.Get()))
		return slices.ContainsFunc(found.Get(), func(f desk.Chat) bool { return f.ID == c.ID && f.Match != "" && f.Query == q })
	}
	fits := func(c desk.Chat) bool {
		return (matches(c.Name, query.Get()) || other(c)) && (scope() == 0 || (scope() == 1) == (c.Scope == desk.Person))
	}
	mine := func() []desk.Chat {
		out := slices.DeleteFunc(slices.Clone(m.snap.Get().Chats), func(c desk.Chat) bool { return !fits(c) })
		slices.SortStableFunc(out, func(a, b desk.Chat) int { return rank(a) - rank(b) })
		return out
	}
	others := func() []desk.Chat {
		out := slices.DeleteFunc(slices.Clone(found.Get()), func(c desk.Chat) bool { return !fits(c) || m.chatOf(c.ID).ID != "" })
		// Who left the company comes last.
		slices.SortStableFunc(out, func(a, b desk.Chat) int {
			if x := m.gone(a.Who); x == m.gone(b.Who) {
				return 0
			} else if x {
				return 1
			}
			return -1
		})
		return out
	}
	// Lark answers at once and WeChat after seconds: each shows as it comes.
	round, stop := 0, func() {}
	look := func(q string) {
		stop()
		var ctx context.Context
		ctx, stop = context.WithCancel(context.Background())
		round++
		mine, first := round, true
		for _, app := range m.searched() {
			for _, kind := range []desk.Scope{desk.Person, desk.Group} {
				searching.Update(func(n int) int { return n + 1 })
				go func() {
					var p desk.Page
					if typed(ctx, q) {
						p, _ = m.svc.Find(ctx, app, kind, q)
					}
					m.post(func() {
						searching.Update(func(n int) int { return n - 1 })
						if round != mine {
							return
						}
						if first {
							found.Set(p.Items)
						} else {
							found.Update(func(all []desk.Chat) []desk.Chat { return append(slices.Clone(all), p.Items...) })
						}
						first = false
					})
				}()
			}
		}
	}
	ui.Watch(query.Get, func(q, _ string) { look(q) })
	// Only Lark says that there is no chat yet.
	seen := m.lookFor(query.Get, func(string) bool { return m.afar() }, []desk.App{desk.Lark}, func(desk.Found) {})
	never := func() []desk.Found {
		if scope() == 2 {
			return nil
		}
		return slices.DeleteFunc(slices.Clone(seen.Get().found), func(p desk.Found) bool { return !p.Never })
	}
	{
		ui.SearchField(query).Placeholder(t.SearchChats).Label(t.SearchChats).Style(s.Height(34))
		list := func(title string, of func() []desk.Chat) {
			ui.Show(func() bool { return len(of()) > 0 }, func() {
				section(func() string { return title + "  " + itoa(len(of())) }, func() {
					ui.For(of, func(c desk.Chat) string { return c.ID }, func(c desk.Chat) {
						between(func() bool { l := of(); return len(l) == 0 || l[0].ID == c.ID })
						m.chatRow(c)
					})
				})
			})
		}
		list(t.Covered, mine)
		list(t.NotCovered, others)
		ui.Show(func() bool { return len(never()) > 0 }, func() {
			section(t.Seek.Never, func() {
				ui.For(never, func(p desk.Found) string { return p.Key }, func(p desk.Found) {
					between(func() bool { l := never(); return len(l) == 0 || l[0].Key == p.Key })
					ui.Row().Style(row, s.Padding(9, 16)).Children(func() {
						m.portrait(p.Key, p.Name, false, 32)
						ui.Text(p.Name).Style(strong, oneLine)
						ui.Text(dotted(p.Match, p.Team)).Style(small, oneLine)
					})
				})
			})
		})
		ui.Show(func() bool { return searching.Get() > 0 }, func() {
			ui.Row().Style(s.Gap(10), s.Justify(s.Center)).Children(func() {
				ui.Spinner().Style(s.Width(14), s.Height(14))
				ui.Text(t.Searching).Style(small)
			})
		})
		ui.Show(func() bool { return searching.Get() == 0 && len(mine())+len(others())+len(never()) == 0 }, func() {
			ui.DynamicOn(func() string {
				q := strings.TrimSpace(query.Get())
				if q == "" {
					return ""
				}
				var in []string
				for _, c := range m.snap.Get().Apps {
					if c.Connected && slices.Contains(m.searched(), c.App) {
						in = append(in, m.appName(c.App))
					}
				}
				if len(in) == 0 {
					return ""
				}
				return t.Seek.NotFound(q, strings.Join(in, t.Seek.And))
			}, func(where string) { nothing(icons.Search, t.NoMatch, where, nil) })
		})
	}
}

// searched are the apps to look for chats in.
func (m *Model) searched() []desk.App {
	out := []desk.App{desk.Lark, desk.WeChat}
	for _, c := range m.snap.Peek().Apps {
		if c.Connected && !slices.Contains(out, c.App) {
			out = append(out, c.App)
		}
	}
	return out
}

// rank puts what needs a look first.
func rank(c desk.Chat) int {
	switch {
	case c.State == desk.Stuck:
		return 0
	case answered(c):
		return 1
	}
	return 2
}

func (m *Model) chatRow(c desk.Chat) {
	t := m.T
	now := func() desk.Chat { return m.chatOf(c.ID) }
	// One that was only found: on if everything in its app is covered.
	on := func() bool {
		if x := now(); x.ID != "" {
			return answered(x)
		}
		return answered(c)
	}
	menu := func(menu *ui.Menu) {
		if x := ui.Untrack(now); x.ID != "" {
			m.chatMenu(menu, x)
		} else if !m.locked.Peek() { // only found: nothing else can be set yet
			menu.Item(t.KeepOut).OnClick(m.about(c, desk.Hold))
		}
	}
	ui.Row().Style(row, s.Padding(9, 16)).ContextMenu(menu).Children(func() {
		m.likeness(c, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Row().Style(s.Gap(6)).Children(func() {
				ui.Text(c.Name).Style(strong, oneLine)
				if c.Match != "" {
					ui.Text(c.Match).Style(small, oneLine)
				}
				m.goneMark(c.Who)
				ui.Show(func() bool { return now().Review }, func() { pill(t.Review, toneAccent) })
				ui.Show(func() bool { return now().Trusted }, func() { pill(t.Trusted, toneGood) })
				ui.Show(func() bool { return now().Mark == "on" }, func() { pill(t.Net.MarkOn, toneQuiet) })
				ui.Show(func() bool { return now().Mark == "off" }, func() { pill(t.Net.MarkOff, toneQuiet) })
			})
			line := func() ui.Element {
				return ui.Text(func() string {
					if x := now(); x.ID != "" {
						return m.under(x)
					}
					return m.under(c)
				}).Style(small, oneLine, s.TextColor(func() s.Color {
					if now().State == desk.Stuck {
						return amber
					}
					return s.Palette.TextMuted
				}))
			}
			ui.DynamicOn(func() desk.Verb { return m.toSession(now()) }, func(do desk.Verb) {
				if do == "" {
					line()
					return
				}
				label := t.OpenSession
				if do == desk.Reopen {
					label = t.Reopen
				}
				ui.ButtonBase().Label(label+" "+c.Name).Tooltip(label).OnClick(m.about(c, do)).
					Style(s.MinWidth(0), s.AlignSelf(s.Start), s.MaxWidth(s.Percent(100)), s.Justify(s.Start)).
					Children(func() { line().Style(s.Hover(s.Underline(true))) })
			})
		})
		ui.Show(func() bool { x := now(); return stopped(x) && x.State != desk.Held }, func() {
			button(t.Resume, nil, plain, m.about(c, desk.Cover)).Disabled(m.locked)
		})
		ui.Show(func() bool { return m.without(now()) }, func() {
			iconButton(icons.SquareTerminal, t.NewSession+" "+c.Name, m.about(c, desk.OpenSession)).Tooltip(t.NewSession).Disabled(m.locked)
		})
		iconButton(icons.Ellipsis, t.More+" "+c.Name, nil).Menu(menu)
		m.toggle(t.Cover+" "+c.Name, on, func(on bool) {
			if on {
				m.about(c, desk.Cover)()
			} else {
				m.about(c, desk.Hold)()
			}
		})
	})
}

func (m *Model) about(c desk.Chat, do desk.Verb) func() {
	return func() { m.Do(desk.Action{Do: do, ID: c.ID, App: c.App, Name: c.Name, Scope: c.Scope}) }
}

// chatMenu is the rest of what can be set for a chat.
func (m *Model) chatMenu(menu *ui.Menu, c desk.Chat) {
	t := m.T
	if c.ID == "" {
		return
	}
	if of := (subject{"person", c.Who, c.Name}); of.Key != "" || c.Scope == desk.Group {
		if c.Scope == desk.Group {
			of = subject{"group", c.ID, c.Name}
		}
		menu.Item(t.Daily.Recent).OnClick(func() { m.Go(pageDaily); m.dayOf(of, "") })
		menu.Separator()
	}
	flip := func(on bool, set, unset desk.Verb) func() {
		if on {
			return m.about(c, unset)
		}
		return m.about(c, set)
	}
	if m.locked.Peek() {
		if m.afar() {
			return
		}
		menu.Item(t.OpenChat[c.App]).OnClick(m.about(c, desk.OpenChat))
		return
	}
	if c.State == desk.Stuck && !stopped(c) {
		menu.Item(t.Resume).OnClick(m.about(c, desk.Cover))
		menu.Separator()
	}
	if c.Followed {
		menu.Item(t.Review).Checked(c.Review).OnClick(flip(c.Review, desk.ReviewOn, desk.Direct))
	}
	menu.Item(t.KeepOut).Checked(c.State == desk.Held).OnClick(flip(c.State == desk.Held, desk.Hold, desk.Admit))
	if m.afar() { // what is left shows something on the Mac, or is set up there
		if c.Followed {
			menu.Item(t.Leave).Danger().OnClick(m.about(c, desk.Leave))
		}
		return
	}
	menu.Item(t.TrustIt).Checked(c.Trusted).OnClick(flip(c.Trusted, desk.Trust, desk.Distrust))
	if m.snap.Peek().Marks != nil && c.Scope == desk.Group {
		n := t.Net
		menu.Submenu(n.MarkTitle, func(sub *ui.Menu) {
			for i, label := range []string{m.follow(), n.MarkOn, n.MarkOff} {
				sub.Item(label).Radio(c.Mark == marks[i]).OnClick(func() {
					m.note(desk.Action{Do: desk.NoteMark, Tag: "chats", ID: c.ID, App: c.App, Text: marks[i]})
				})
			}
		})
	}
	menu.Separator()
	if c.Session == desk.Closed {
		menu.Item(t.Reopen).OnClick(m.about(c, desk.Reopen))
	} else if c.Session != desk.NoSession {
		menu.Item(t.OpenSession).OnClick(m.about(c, desk.OpenSession))
	}
	menu.Item(t.OpenChat[c.App]).OnClick(m.about(c, desk.OpenChat))
	if c.Followed {
		menu.Separator()
		menu.Item(t.Leave).Danger().OnClick(m.about(c, desk.Leave))
	}
}
