package view

import (
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// Updates is where the app stands with new versions of itself. What shikigami
// says of its own is in the snapshot.
type Updates struct {
	// Auto: new versions are installed without asking, shikigami's too.
	Auto bool
	// Found is a newer version, and Ready means that it is installed and runs
	// once the app starts again.
	Found string
	Ready bool
	// Busy: what the user asked for is under way. Failed: it did not work.
	Busy, Failed bool
	// Later: what was found is installed in a while, or now with a click.
	Later   bool
	Checked time.Time
	// Brew: Homebrew is here and could look after this. Brewing: it is taking over.
	// Unbrewed: that did not work, and all is as before.
	Brew, Brewing, Unbrewed bool
	// Fresh is the version that the app has just become, until that is read.
	Fresh string
}

// Updater does it. The model has none where something else updates the app.
type Updater interface {
	// Update looks for new versions of the app and of shikigami, and installs
	// what there is.
	Update()
	// Restart starts the installed version, on the same page.
	Restart()
	SetAuto(on bool)
	// Brew leaves the updates to Homebrew.
	Brew()
}

// newer is the one line about a new version, out of the way of everything else.
func (m *Model) newer() {
	type shown struct {
		version             string
		ready, fresh, going bool
	}
	ui.DynamicOn(func() shown {
		u := m.Updates.Get()
		switch {
		case m.Updater == nil:
			return shown{}
		case u.Found != "" && (u.Ready || !u.Auto || u.Failed || u.Busy || u.Later):
			return shown{version: u.Found, ready: u.Ready, going: u.Busy && !u.Ready}
		case u.Fresh != "":
			return shown{version: u.Fresh, fresh: true}
		}
		return shown{} // it is being installed, and nobody has to do anything
	}, func(x shown) {
		if x.version == "" {
			return
		}
		t := m.T.Update
		title := t.Found(x.version)
		switch {
		case x.ready:
			title = t.Ready(x.version)
		case x.fresh:
			title = t.Updated(x.version)
		}
		ui.Column().Label(title).Style(s.Margin(0, 10), s.Padding(10, 12), s.Gap(8), s.Radius(10), s.Background(accentTint), s.NoShrink(true)).Children(func() {
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				ui.Text(title).Style(strong, s.Grow(1), s.MinWidth(0))
				if x.fresh {
					iconButton(icons.X, t.Close, func() {
						m.Updates.Update(func(u Updates) Updates { u.Fresh = ""; return u })
					}).Style(s.Width(22), s.Height(22), s.Margin(-2, -4, -2, 0))
				}
			})
			switch {
			case x.fresh:
				if news := t.News[x.version]; news != "" {
					ui.Text(news).Style(small)
				}
			case x.ready:
				button(t.Restart, nil, primary, m.Updater.Restart).Style(s.Width(s.Fill))
			case x.going:
				ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					ui.Spinner().Style(s.Width(14), s.Height(14))
					ui.Text(t.Checking).Style(small)
				})
			default:
				button(t.Do, nil, primary, m.Updater.Update).Style(s.Width(s.Fill))
			}
		})
	})
}

// Unsaved: a restart would lose what the user is in the middle of.
func (m *Model) Unsaved() bool {
	if m.question.Peek() != nil || m.wanting.Peek() != nil || m.sending.Peek() || m.linking.Peek() || m.opening.Peek() {
		return true
	}
	for _, x := range m.answers {
		if strings.TrimSpace(x.Peek()) != "" {
			return true
		}
	}
	return false
}

// updateSection is what is installed, whether it is the newest, and one button
// for both.
func (m *Model) updateSection() {
	t := m.T.Update
	section(t.Title, func() {
		auto := ui.NewSignal(m.Updates.Peek().Auto)
		ui.Watch(func() bool { return m.Updates.Get().Auto }, func(on, _ bool) { auto.Set(on) })
		setting(t.Auto, t.AutoSub, func() {
			ui.Switch(auto, "").Label(t.Auto).OnChange(func() { m.Updater.SetAuto(auto.Peek()) })
		})
		line()
		setting(t.App, func() string {
			u, how := m.Updates.Get(), ""
			switch {
			case u.Ready:
				how = t.Waits(u.Found)
			case u.Found != "":
				how = t.IsOut(u.Found)
			case !u.Checked.IsZero():
				how = t.Latest
			}
			return dotted(m.AppVersion, how)
		}, func() {
			ui.Show(func() bool { return m.Updates.Get().Ready }, func() { button(t.Restart, nil, primary, m.Updater.Restart) })
		})
		line()
		setting(m.T.AppName, func() string {
			x, how := m.snap.Get(), ""
			switch {
			case x.Behind == desk.Renewing:
				how = t.Renewing
			case x.Update == nil:
			case desk.Older(x.Version, x.Update.Latest) && x.Update.Failed:
				how = t.Stuck
			case desk.Older(x.Version, x.Update.Latest):
				how = t.IsOut(x.Update.Latest)
			case x.Update.Latest != "":
				how = t.Latest
			}
			return dotted(x.Version, how)
		}, func() {})
		line()
		setting(t.LastCheck, func() string {
			u, at := m.Updates.Get(), m.Updates.Get().Checked
			if x := m.snap.Get().Update; x != nil && x.Checked.After(at) {
				at = x.Checked
			}
			switch {
			case u.Busy:
				return t.Checking
			case u.Failed:
				return t.Failed
			case at.IsZero():
				return t.Never
			}
			return m.ago(at)()
		}, func() {
			ui.DynamicOn(func() bool { return m.Updates.Get().Busy }, func(busy bool) {
				if busy {
					ui.Spinner().Style(s.Width(18), s.Height(18), s.Margin(0, 6))
					return
				}
				button(t.Check, icons.RefreshCw, plain, m.Updater.Update)
			})
		})
		ui.Show(func() bool { return m.Updates.Get().Brew }, func() {
			ui.Column().Style(s.Width(s.Fill)).Children(func() {
				line()
				setting("Homebrew", func() string {
					switch u := m.Updates.Get(); {
					case u.Brewing:
						return t.Brewing
					case u.Unbrewed:
						return t.BrewFailed
					}
					return t.BrewSub
				}, func() {
					ui.DynamicOn(func() bool { return m.Updates.Get().Brewing }, func(on bool) {
						if on {
							ui.Spinner().Style(s.Width(18), s.Height(18), s.Margin(0, 6))
							return
						}
						button(t.Brew, nil, plain, m.Updater.Brew)
					})
				})
			})
		})
	})
}
