package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// What macOS can allow the app, in the order of the settings.
const (
	Notices   = "notices"
	Calendar  = "calendar"
	Reminders = "reminders"
	Terminals = "terminals"
)

// Permitted takes in what LookPermits found, unless the settings are closed by
// now.
func (m *Model) Permitted(x map[string]string) {
	if m.page.Peek() == pageSettings {
		m.Permits.Set(x)
	}
}

// uses says whether anything that is on needs it.
func (m *Model) uses(what string) bool {
	switch what {
	case Notices:
		n := m.snap.Get().Notify
		shows := func(h desk.How) bool { return h == desk.Banner || h == desk.List || h == desk.OnIsland && m.NoIsland }
		return n != nil && (shows(n.Decide) || shows(n.Fault) || shows(n.FYI))
	case Calendar:
		x := m.dates()
		return len(x.Write) > 0 || len(x.Move) > 0 || x.On && x.Place != "far"
	case Reminders:
		return m.dates().On || m.uses(Calendar)
	}
	return true // the state of the terminals says it
}

// allowButton asks for what is not allowed yet, or leads to where it is changed.
func (m *Model) allowButton(state string, k look, do func()) ui.Element {
	if state == "denied" {
		return button(m.T.Dates.Settings, nil, k, do)
	}
	return button(m.T.Dates.Allow, nil, k, do)
}

// permitSection is what the app may do on this Mac, of what it uses.
func (m *Model) permitSection() {
	t := m.T.Permits
	m.LookPermits()
	ui.OnCleanup(func() { m.Permits.Set(nil) })
	type permit struct{ what, state string }
	list := func() (all []permit) {
		x := m.Permits.Get()
		for _, what := range []string{Notices, Calendar, Reminders, Terminals} {
			if _, known := t.State[x[what]]; known && m.uses(what) {
				all = append(all, permit{what, x[what]})
			}
		}
		return all
	}
	ui.Show(func() bool { return len(list()) > 0 }, func() {
		section(t.Title, func() {
			rows(list, func(x permit) {
				setting(t.Names[x.what], t.About[x.what], func() {
					ui.Text(t.State[x.state]).Style(small, s.NoShrink(true))
					if x.state != "granted" {
						m.allowButton(x.state, plain, func() { m.Allow(x.what) }).Label(t.Names[x.what] + " " + t.State[x.state])
					}
				})
			})
		})
	})
}
