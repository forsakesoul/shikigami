package view

import (
	"maps"
	"strings"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// ticks are what the user changed of the ticks that the list came with.
type ticks = *ui.Signal[map[string]bool]

func newTicks() ticks { return ui.NewSignalFunc(map[string]bool{}, nil) }

func ticked(t map[string]bool, x desk.Extra) bool {
	if on, ok := t[x.ID]; ok {
		return on
	}
	return x.On
}

// more is what is recommended, never nil.
func (m *Model) more() desk.Extras {
	if x := m.snap.Get().Extras; x != nil {
		return *x
	}
	return desk.Extras{}
}

func canGet(x desk.Extra) bool { return x.State == "missing" || x.State == "failed" }

// left are the IDs of these that a press installs.
func left(t ticks, list []desk.Extra) string {
	var ids []string
	for _, x := range list {
		if canGet(x) && ticked(t.Get(), x) {
			ids = append(ids, x.ID)
		}
	}
	return strings.Join(ids, " ")
}

func (m *Model) lookExtras() {
	if !m.locked.Peek() {
		m.Do(desk.Action{Do: desk.LookExtras})
	}
}

// stepExtras is the first step: what goes well with Shikigami, to install in
// one go.
func (m *Model) stepExtras(t ticks) {
	w := m.T.Extras
	titled(w.Title, w.Sub)
	all := func() []desk.Extra { return m.more().Items }
	ui.Column().Style(card).Children(func() { m.extraRows(t, all) })
	m.getExtras(t, all)
}

// getExtras is the button for all of these that are ticked.
func (m *Model) getExtras(t ticks, list func() []desk.Extra) {
	w := m.T.Extras
	ui.Row().Style(s.Gap(10), s.Align(s.Center), s.Padding(0, 4)).Children(func() {
		ui.Show(func() bool { return m.more().Busy }, func() {
			ui.Spinner().Style(s.Width(16), s.Height(16))
			ui.Text(w.Goes).Style(small, s.Grow(1), s.MinWidth(0))
		})
		ui.Show(func() bool { return !m.more().Busy && left(t, list()) != "" }, func() {
			button(func() string {
				for _, x := range list() {
					if x.State == "failed" && ticked(t.Get(), x) {
						return w.Again
					}
				}
				return w.Get
			}, icons.Download, primary, func() {
				m.Do(desk.Action{Do: desk.GetExtras, Text: ui.Untrack(func() string { return left(t, list()) })})
			}).Disabled(m.locked)
		})
	})
}

func (m *Model) extraRows(t ticks, list func() []desk.Extra) {
	w := m.T.Extras
	ui.For(list, func(x desk.Extra) string { return x.ID }, func(was desk.Extra) {
		now := func() desk.Extra {
			return find(m.more().Items, func(x desk.Extra) bool { return x.ID == was.ID })
		}
		between(func() bool { l := list(); return len(l) == 0 || l[0].ID == was.ID })
		ui.Row().Style(row, s.Gap(12)).Children(func() {
			ui.Box().Style(s.Width(20), s.NoShrink(true)).Children(func() {
				ui.DynamicOn(func() string { return now().State }, func(state string) {
					switch state {
					case "here":
						glyph(icons.Check, toneGood, 20)
					case "works":
						ui.Spinner().Style(s.Width(16), s.Height(16))
					case "missing", "failed":
						on := ui.NewSignal(ticked(t.Peek(), was))
						ui.Checkbox(on, "").Label(was.Title).OnChange(func() {
							t.Update(func(old map[string]bool) map[string]bool {
								next := maps.Clone(old)
								next[was.ID] = on.Peek()
								return next
							})
						})
					}
				})
			})
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
				ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					ui.Text(was.Title).Style(strong)
					if was.Best {
						pill(w.Best, toneAccent)
					}
				})
				ui.Text(was.Line).Style(small)
				ui.Text(func() string {
					if x := now(); x.State == "here" {
						return x.Next
					}
					return was.Note
				}).Style(small)
				ui.Show(func() bool { return now().State == "failed" }, func() {
					ui.Text(func() string { return w.Faults[now().Fault] }).Style(small, s.TextColor(red))
				})
			})
			if was.Link != "" {
				button(w.Terms, icons.ExternalLink, bare, func() { openLink(was.Link) }).Label(w.Terms + " " + was.Title)
			}
			ui.Text(func() string {
				switch x := now(); {
				case x.State == "here":
					return w.Here
				case x.State == "waits":
					return w.Waits
				case x.State == "works" && x.Percent > 0:
					return w.Percent(x.Percent)
				case x.State == "works":
					return w.Works
				}
				return w.Size(was.MB)
			}).Style(small, s.NoWrap(true), s.NoShrink(true))
		})
	})
}

// openLink is replaced in tests.
var openLink = func(url string) { _ = mygo.Shell.OpenExternal(url) }

// restExtras is on the page of tools: one line for what is recommended and
// missing, with the list behind it. What needs a tick of the user's own is not
// a reason to show it.
func (m *Model) restExtras() {
	if ui.Untrack(m.snap.Get).Extras == nil {
		return
	}
	m.lookExtras()
	w, t, wide, seen := m.T.Extras, newTicks(), ui.NewSignal(false), false
	names := func() string {
		var out []string
		for _, x := range m.more().Items {
			if x.State != "here" && x.On {
				out = append(out, x.Title)
			}
		}
		return strings.Join(out, " · ")
	}
	ui.Show(func() bool { seen = seen || wide.Get(); return names() != "" || seen && len(m.more().Items) > 0 }, func() {
		ui.Column().Style(card).Children(func() {
			ui.Row().Style(row, s.Gap(12)).Children(func() {
				glyph(icons.Download, toneAccent, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
					ui.Text(func() string {
						if names() == "" {
							return w.Title
						}
						return w.More
					}).Style(strong)
					ui.Text(names).Style(small)
				})
				ui.Show(func() bool { return !wide.Get() }, func() {
					button(w.See, nil, plain, func() { wide.Set(true) }).Label(w.See + " " + w.Title)
				})
			})
			ui.Show(wide.Get, func() {
				line()
				m.extraRows(t, func() []desk.Extra { return m.more().Items })
				line()
				ui.Box().Style(s.Padding(12, 14)).Children(func() { m.getExtras(t, func() []desk.Extra { return m.more().Items }) })
			})
		})
	})
}

// aiSignIns has a button for each AI that is here and can be signed in to.
func (m *Model) aiSignIns() {
	out := func() []desk.FoundAI {
		var l []desk.FoundAI
		if x := m.snap.Get().AI; x != nil && m.snap.Get().Extras != nil {
			for _, y := range x.Found {
				if y.Signs() {
					l = append(l, y)
				}
			}
		}
		return l
	}
	ui.For(out, func(x desk.FoundAI) string { return x.ID }, func(x desk.FoundAI) {
		button(m.T.Extras.SignIn(x.Name), nil, primary, func() { m.Do(desk.Action{Do: desk.SignInAI, ID: x.ID}) }).Disabled(m.locked)
	})
}
