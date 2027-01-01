package view

import (
	"context"
	"runtime"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// lookAgainAfter is how old a checkup gets while shikigami goes on not answering.
const lookAgainAfter = time.Minute

// lookInto finds out why shikigami does not answer. A later look shows once it
// is complete, so that the page does not empty itself while it is read.
func (m *Model) lookInto() {
	if m.Checkup == nil || m.afar() || m.checking != nil || time.Since(m.checked) < lookAgainAfter {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	m.checking = cancel
	first := m.checked.IsZero()
	if first {
		m.lastCheck.Set(desk.Checkup{})
	}
	go func() {
		var last desk.Checkup
		m.Checkup(ctx, func(c desk.Checkup) {
			last = c
			if first {
				m.post(func() {
					if ctx.Err() == nil {
						m.lastCheck.Set(c)
					}
				})
			}
		})
		m.post(func() {
			if ctx.Err() != nil {
				return
			}
			cancel()
			last.Done = true
			m.checking, m.checked = nil, time.Now()
			m.lastCheck.Set(last)
		})
	}()
}

// forget ends a checkup: it answers again, or the user has it try anew.
func (m *Model) forget() {
	if m.checking != nil {
		m.checking()
	}
	m.checking, m.checked = nil, time.Time{}
}

// skip has shikigami start without a chat app.
func (m *Model) skip(app desk.App) {
	m.forget()
	m.phase.Set(loading)
	go func() {
		_, err := m.svc.Do(context.Background(), desk.Action{Do: desk.Skip, App: app})
		m.post(func() {
			if err != nil {
				m.fail(err)
			}
			m.load()
		})
	}()
}

// skippable is the app to offer that for: the one it is known to stand at, or
// else one that does not answer either.
func skippable(c desk.Checkup) (app desk.App, sure bool) {
	if desk.Skippable(desk.App(c.At)) {
		return desk.App(c.At), true
	}
	if l := c.Mute(); c.At == "" && len(l) > 0 {
		return l[0], false
	}
	return "", false
}

func updating(c desk.Checkup) bool {
	return slices.ContainsFunc(c.Found, func(f desk.CheckedItem) bool { return f.What == "update" && f.State == "running" })
}

func (m *Model) stuckTitle(c desk.Checkup) string {
	t := m.T.Stuck
	switch c.Was {
	case "mute":
		return t.Mute(int(c.Waited.Seconds()))
	case "ended":
		return t.Ended
	case "start":
		return t.Start
	case "lost":
		return t.Lost
	}
	return m.T.Failures[desk.Silent].Title
}

// stuckAt is the sentence on where it stands still. While that is being looked
// into it says so.
func (m *Model) stuckAt(c desk.Checkup) string {
	t := m.T.Stuck
	app := desk.App(c.At)
	switch {
	case updating(c):
		return t.Updating
	case c.At == "data":
		return t.AtData
	case c.At != "":
		return t.At(m.T.Net.Apps[string(app)])
	case !c.Done:
		return t.Checking
	}
	return t.Unknown
}

func (m *Model) stuckSub(c desk.Checkup) string {
	out := m.stuckAt(c)
	if app, sure := skippable(c); app != "" && !updating(c) {
		name := m.T.Net.Apps[string(app)]
		if sure {
			return out + m.T.Space + m.T.Stuck.CanSkip(name)
		}
		return out + m.T.Space + m.T.Stuck.Maybe(name)
	}
	return out
}

// foundRow is what a thing that was looked at is called, and how it is.
func (m *Model) foundRow(f desk.CheckedItem) (title, sub string, look tone) {
	t := m.T.Stuck
	is := t.States[f.What+":"+f.State]
	if is == "" {
		is = t.States[f.State]
	}
	switch f.State {
	case "ok", "ready":
		look = toneGood
	case "idle", "approval":
		look = toneQuiet
	case "running", "unclear", "signin":
		look = toneWait
	default:
		look = toneBad
	}
	switch f.What {
	case "program":
		return t.Program, dotted(f.Name, is), look
	case "data":
		return t.Data, is, look
	case "update":
		return t.Update, is, look
	case "ai":
		return t.AI, dotted(f.Name, is), look
	}
	return m.T.Net.Apps[f.Name], is, look
}

// worstFirst are the things that were looked at, what is wrong on top.
func (m *Model) worstFirst(c desk.Checkup) []desk.CheckedItem {
	bad := func(f desk.CheckedItem) int {
		if _, _, look := m.foundRow(f); look == toneBad {
			return 0
		}
		return 1
	}
	return slices.SortedStableFunc(slices.Values(c.Found), func(a, b desk.CheckedItem) int { return bad(a) - bad(b) })
}

// stuckReport is the page as text, for whoever is asked for help.
func (m *Model) stuckReport(c desk.Checkup) string {
	t := m.T.Stuck
	head := []string{"Shikigami app " + m.AppVersion, runtime.GOOS + " " + runtime.GOARCH}
	out := []string{strings.Join(head, " · "), m.stuckTitle(c)}
	if c.Was == "ended" {
		out[1] += " · " + t.Exit(c.Exit)
	}
	out = append(out, m.stuckAt(c))
	for _, f := range m.worstFirst(c) {
		title, sub, _ := m.foundRow(f)
		out = append(out, "- "+title+m.T.Agenda.Colon+sub)
	}
	return strings.Join(out, "\n")
}

// unanswered is the whole page while shikigami does not answer: what is known of
// why, and what can be done.
func (m *Model) unanswered() {
	t := m.T.Stuck
	c := m.lastCheck.Get
	m.sheet(func() {
		ui.Column().Style(s.Gap(16), s.Margin(12, 0, 0, 0), s.NoShrink(true)).Children(func() {
			titled(func() string { return m.stuckTitle(c()) }, func() string { return m.stuckSub(c()) })
			ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
				ui.DynamicOn(func() desk.App {
					if updating(c()) {
						return ""
					}
					app, _ := skippable(c())
					return app
				}, func(app desk.App) {
					if app == "" {
						button(t.Retry, icons.RefreshCw, primary, m.Reload)
						return
					}
					button(t.Skip(m.T.Net.Apps[string(app)]), nil, primary, func() { m.skip(app) })
					button(t.Retry, icons.RefreshCw, plain, m.Reload)
				})
				button(t.Copy, icons.Copy, plain, func() {
					clip(m.stuckReport(m.lastCheck.Peek()))
					m.say(ui.Toast{Title: t.Copied})
				}).Disabled(func() bool { return !c().Done })
			})
		})
		section(t.Looked, func() {
			ui.For(func() []desk.CheckedItem { return m.worstFirst(c()) }, func(f desk.CheckedItem) desk.CheckedItem { return f }, func(f desk.CheckedItem) {
				between(func() bool { l := m.worstFirst(c()); return len(l) == 0 || l[0] == f })
				title, sub, look := m.foundRow(f)
				ui.Row().Style(row, s.Gap(12)).Children(func() {
					ui.Box().Style(s.Width(8), s.Height(8), s.Radius(4), s.NoShrink(true), s.Background(look.ink))
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
						ui.Text(title).Style(strong)
						ui.Text(sub).Style(small)
					})
					if app := desk.App(f.Name); f.What == "app" && f.State == "mute" && appsGuide[app] != "" {
						button(m.T.Apps.See, icons.ExternalLink, plain, func() { openGuide(app) }).Label(m.T.Apps.See + " " + title)
					}
				})
			})
			ui.Show(func() bool { return !c().Done }, func() {
				ui.Show(func() bool { return len(c().Found) > 0 }, line)
				ui.Row().Style(row, s.Gap(12)).Children(func() {
					ui.Spinner().Style(s.Width(14), s.Height(14))
					ui.Text(t.Checking).Style(small)
				})
			})
		})
		ui.Text(t.Private).Style(small, s.Padding(0, 4), s.Margin(-16, 0, 0, 0))
	})
}
