package view

import (
	"cmp"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func boxed(fn func()) { ui.Column().Style(card).Children(fn) }

func (m *Model) appNames(apps []desk.App) string {
	var out []string
	for _, a := range apps {
		out = append(out, m.T.Net.Apps[string(a)])
	}
	return strings.Join(out, m.T.Assist.Between)
}

// replied is what a question came to: the answer first, then what it is from.
func (m *Model) replied(p desk.Outcome, shut func() bool, press func(do desk.Verb, text string)) {
	t := m.T.Assist
	say := func(text string) { ui.Text(text).Style(normal).Selectable() }
	aside := func(on bool, text string) {
		if on && text != "" {
			ui.Text(text).Style(small)
		}
	}
	app := m.appNames(p.Apps)
	switch p.Kind {
	case "state":
		if len(p.Things) == 0 {
			return
		}
		x := p.Things[0]
		is := t.Is[p.Is]
		if p.Is == "session" && p.By != "" {
			is = t.BySession(p.By)
		}
		boxed(func() {
			ui.Row().Style(row).Children(func() {
				m.oneOf(x, is)
				if p.Session && !onPhone {
					button(t.OpenIt, nil, plain, func() { m.Do(desk.Action{Do: desk.OpenSession, ID: x.ID, App: x.App, Name: x.Name}) }).Label(t.OpenIt + " " + x.Name).Style(s.NoShrink(true))
				}
				if p.State == "open" && p.Job == "" {
					button(t.CoverIt, nil, plain, func() { press(desk.SayYes, "") }).Label(t.CoverIt + " " + x.Name).Style(s.NoShrink(true)).Disabled(shut)
				}
			})
			if p.Job != "" {
				ui.Column().Style(s.Padding(0, 16, 14), s.Gap(6)).Children(func() {
					ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
						do := t.NewSession
						if p.Session {
							do = t.GiveIt
						}
						button(do, nil, primary, func() { press(desk.SayWork, "") }).Label(do + " " + x.Name).Disabled(shut)
						if p.State == "open" {
							button(t.CoverIt, nil, plain, func() { press(desk.SayYes, "") }).Label(t.CoverIt + " " + x.Name).Disabled(shut)
						}
					})
					ui.Text(t.Reads[p.Reads]).Style(small)
				})
			}
		})
		aside(p.Open == "done", t.Opened)
		aside(p.Open == "no", t.NotOpened)
		aside(!p.Until.IsZero(), m.T.YoursUntil(p.Until))
		aside(p.Paused, t.WhilePaused)
		aside(p.Trial, t.Trial)
		aside(len(p.Silent) > 0, t.Silent(m.appNames(p.Silent)))
	case "work":
		title := t.OfSession(p.By)
		if p.By == "" && len(p.Things) > 0 {
			title = p.Things[0].Name
		}
		icon, look := icons.SquareTerminal, toneQuiet
		switch p.Is {
		case "done":
			icon, look = icons.Check, toneGood
		case "needs", "closed":
			icon, look = icons.CircleAlert, toneWait
		}
		sub := t.Job[p.Is]
		if p.Text != "" {
			sub = dotted(sub, p.Text)
		}
		var open func()
		if p.Ref != "" && !onPhone {
			open = func() {
				button(t.OpenIt, nil, plain, func() { m.Do(desk.Action{Do: desk.Open, ID: p.Ref, Name: p.By}) }).Label(t.OpenIt + " " + p.By).Style(s.NoShrink(true))
			}
		}
		m.oneThing(icon, look, title, sub, open)
	case "app":
		switch p.Is {
		case "unlinked":
			say(t.NotLinked(app))
			if !onPhone {
				ui.Row().Children(func() {
					button(t.Connect, nil, plain, func() {
						if len(p.Apps) == 1 {
							m.toSetting("app " + string(p.Apps[0]))
							return
						}
						m.toSetting(setLinks)
					})
				})
			}
			return
		case "none":
			say(t.NoneIn(app))
		case "all":
			say(t.EveryIn(app))
		default:
			say(t.SomeIn(app, p.Total))
		}
		m.whoms(p.Things)
		m.moreOf(p, m.toAll)
		aside(p.Why == "signin", t.SignIn(app))
		aside(p.Why == "trouble", t.Trouble(app))
		aside(p.Paused, t.WhilePaused)
		aside(p.Trial, t.Trial)
	case "person":
		if len(p.Things) == 0 {
			return
		}
		x := p.Things[0]
		say(dotted(x.Name, p.By))
		switch {
		case p.Text != "":
			say(p.Text)
		case p.By == "" && p.Recall == "":
			ui.Text(t.OnlyName).Style(small)
		}
		if p.Recall != "" {
			ui.Text(p.Recall).Style(normal, s.TextColor(s.Palette.TextMuted)).Selectable()
		}
		if p.Noted {
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				if p.Undo == "can" {
					ui.Text(m.T.Recall.Kept).Style(small, s.Grow(1))
					button(m.T.Undo, nil, bare, func() { press(desk.SayUndo, "") }).Label(m.T.Undo + " " + p.Recall).Disabled(shut)
					return
				}
				ui.Text(cmp.Or(map[string]string{"done": t.Undone, "moved": t.Moved}[p.Undo], m.T.Recall.Kept)).Style(small)
			})
		}
		aside(p.Is == "left", t.Left)
		if !onPhone {
			ui.Row().Children(func() { button(m.T.PeopleTab, icons.ChevronRight, bare, func() { m.showPerson(x.ID) }) })
		}
	case "day":
		switch {
		case p.Total > 0:
			say(t.Day[p.Day](p.Total))
		case p.Why == "early":
			say(t.Early)
		case p.Name != "":
			say(t.NoneDay(p.Name))
		default:
			say(t.Empty[p.Day])
		}
		m.sources(p.Rows)
		ui.Row().Children(func() {
			button(t.Report, icons.ChevronRight, bare, func() { m.jump(func() { m.leadTo(pageDaily); m.Day(p.Ref) }) })
		})
	case "due":
		if p.Total == 0 {
			say(t.NoneDue(p.Name))
			return
		}
		say(t.Due(p.Total))
		m.sources(p.Rows)
		if !onPhone {
			m.moreOf(desk.Outcome{Total: p.Total - len(p.Rows)}, func() { m.Go(pageDates) })
		}
	case "matter":
		switch {
		case p.Text != "":
			say(p.Text)
			ui.Text(m.T.Memory.From).Style(small)
		case p.Why == "weak":
			say(t.Missing["matter"](p.Name, ""))
			ui.Text(m.T.Memory.Weak).Style(small)
		default:
			say(m.T.Memory.NoAnswer)
		}
		m.sources(p.Rows)
	case "help":
		say(p.Text)
		ui.Text(m.T.Memory.From).Style(small)
		m.sources(p.Rows)
	case "which":
		say(t.WhichOne)
	case "missing":
		// Without all of them nobody can say that there is none.
		if len(p.Silent) > 0 {
			m.oneThing(icons.CircleAlert, toneWait, t.Unsure(p.Name), t.Silent(m.appNames(p.Silent)), func() {
				button(t.Again, nil, plain, func() { press(desk.SayAgain, "") }).Label(t.Again + " " + p.Name).Style(s.NoShrink(true)).Disabled(shut)
			})
			return
		}
		if fn := t.Missing[p.Act]; fn != nil {
			say(fn(p.Name, app))
		}
	}
}

// oneThing is a card with one thing on it, and perhaps a button beside that.
func (m *Model) oneThing(icon *ui.SVG, look tone, title, sub string, more func()) {
	boxed(func() {
		ui.Row().Style(row).Children(func() {
			glyph(icon, look, 32)
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
				ui.Text(title).Style(strong)
				if sub != "" {
					ui.Text(sub).Style(small)
				}
			})
			if more != nil {
				more()
			}
		})
	})
}

// appLinks open the chat apps themselves.
var appLinks = map[desk.App]string{desk.Lark: "lark://", desk.WeChat: "weixin://", desk.DingTalk: "dingtalk://", desk.Slack: "slack://", desk.Telegram: "tg://", desk.WhatsApp: "whatsapp://"}

// notHere is what the assistant cannot do, with the way to where it is done.
func (m *Model) notHere(p desk.Outcome) {
	t, sub, more := m.T.Assist, "", (func())(nil)
	open := func(name string, fn func()) func() {
		return func() { button(t.ToApp(name), nil, plain, fn).Style(s.NoShrink(true)) }
	}
	if x := find(m.Places(), func(x Place) bool { return x.ID == p.Page }); x.ID != "" {
		sub, more = t.OnPage(x.Label), open(x.Label, func() { m.Go(x.ID) })
	} else if p.Page == "" && len(p.Apps) == 1 && appLinks[p.Apps[0]] != "" {
		name := m.appNames(p.Apps)
		sub, more = t.InApp(name), open(name, func() { openLink(appLinks[p.Apps[0]]) })
	}
	m.oneThing(icons.CircleAlert, toneWait, t.Page, sub, more)
}

func (m *Model) whoms(all []desk.Whom) {
	if len(all) == 0 {
		return
	}
	boxed(func() {
		for i, x := range all {
			between(func() bool { return i == 0 })
			ui.Row().Style(row).Children(func() { m.oneOf(x, "") })
		}
	})
}

// sources are the lines of an answer. On the Mac each opens where it is from.
func (m *Model) sources(rows []desk.Row) {
	if len(rows) == 0 {
		return
	}
	boxed(func() {
		for i, r := range rows {
			between(func() bool { return i == 0 })
			title := r.Title
			if title == "" {
				title = m.T.Memory.Kind[r.Kind]
			}
			line := func() {
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
					ui.Text(title).Style(strong)
					if r.Line != "" {
						ui.Text(r.Line).Style(normal, s.TextColor(s.Palette.TextMuted))
					}
					at := ""
					if !r.At.IsZero() {
						at = m.when(desk.When{At: r.At})
					}
					if about := dotted(map[string]string{"done": m.T.Memory.Done, "open": m.T.Memory.Going, "waits": m.T.Memory.Going}[r.State], m.T.Net.Apps[string(r.App)], at); about != "" {
						ui.Text(about).Style(small)
					}
					m.originLine(r.Origins)
				})
			}
			open := map[string]func(){
				"matter":  func() { m.openThing(r.Ref) },
				"date":    func() { m.Go(pageDates) },
				"session": func() { m.Do(desk.Action{Do: desk.Open, ID: r.Ref, Name: r.Title}) },
				"docs":    func() { openLink(repo + "/blob/main/docs/" + r.Ref) },
			}[r.Kind]
			if open == nil || onPhone || r.Ref == "" {
				ui.Row().Style(row).Children(line)
				continue
			}
			ui.ButtonBase().Label(title).OnClick(open).Style(row, s.Width(s.Fill), s.Justify(s.Start), s.Hover(s.Background(s.Palette.SurfaceHover))).Children(func() {
				line()
				ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.TextColor(s.Palette.TextMuted), s.NoShrink(true))
			})
		}
	})
}
