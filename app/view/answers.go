package view

import (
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
		switch is := t.Is[p.Is]; {
		case p.Is == "session" && p.By != "":
			say(t.BySession(x.Name, p.By))
		case is != nil:
			say(is(x.Name))
		}
		boxed(func() {
			ui.Row().Style(row).Children(func() {
				m.oneOf(x, "")
				if p.State == "open" {
					button(t.CoverIt, nil, plain, func() { press(desk.SayYes, "") }).Label(t.CoverIt + " " + x.Name).Style(s.NoShrink(true)).Disabled(shut)
				}
			})
		})
		aside(!p.Until.IsZero(), m.T.YoursUntil(p.Until))
		aside(p.Paused, t.WhilePaused)
		aside(p.Trial, t.Trial)
	case "app":
		switch p.Is {
		case "unlinked":
			say(t.NotLinked(app))
			if !onPhone {
				ui.Row().Children(func() { button(t.Connect, nil, plain, func() { m.Go(pageSettings) }) })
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
		case p.By == "":
			ui.Text(t.OnlyName).Style(small)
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
			button(t.Report, icons.ChevronRight, bare, func() { m.Go(pageDaily); m.Day(p.Ref) })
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
		if fn := t.Missing[p.Act]; fn != nil {
			say(fn(p.Name, app))
		}
		aside(len(p.Silent) > 0, t.Silent(m.appNames(p.Silent)))
	}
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
