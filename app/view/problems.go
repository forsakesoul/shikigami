package view

import (
	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// ReadProblems asks what sessions noted about Shikigami itself.
func (m *Model) ReadProblems() { m.tellProblems() }

// tellProblems passes on a click. It goes past the service, like the
// anonymous count: what does not work may be the service.
func (m *Model) tellProblems(words ...string) {
	if m.Reporter == nil || (len(words) > 0 && m.reporting.Peek()) {
		return
	}
	if len(words) > 0 {
		m.reporting.Set(true)
		m.problemClicks++
	}
	clicks := m.problemClicks
	go func() {
		x, err := m.Reporter(words...)
		m.post(func() {
			if len(words) > 0 {
				m.reporting.Set(false)
			} else if m.problemClicks != clicks {
				return // read before the click, whose own answer is newer
			}
			if err != nil {
				if len(words) > 0 {
					m.fail(err)
					m.undone.Update(func(n int) int { return n + 1 }) // the choice goes back
				}
				return
			}
			open := x.Open
			x.Open = nil
			m.Problems.Set(x)
			for _, page := range open {
				if err := m.Browse(page); err != nil {
					m.fail(err)
				}
			}
		})
	}()
}

func browse(page string) error { return mygo.Shell.OpenExternal(page) }

type problemsKey struct {
	mode   string
	undone int
}

var problemModes = []string{desk.ProblemsAsk, desk.ProblemsAuto, desk.ProblemsLocal}

// problemSection says who sends what sessions noted, and shows each one word
// for word before the user sends it.
func (m *Model) problemSection() {
	t := m.T.Problems
	waiting := func() []desk.Problem { return m.Problems.Get().Waiting() }
	ui.Show(func() bool { return m.Problems.Get().Mode != "" }, func() {
		section(t.Title, func() {
			// Made anew with every answer, so that the choice shows what is.
			ui.DynamicOn(func() problemsKey { return problemsKey{m.Problems.Get().Mode, m.undone.Get()} }, func(k problemsKey) {
				at := 0
				for i, x := range problemModes {
					if x == k.mode {
						at = i
					}
				}
				setting(t.Who, t.Subs[at], func() {
					v := ui.NewSignal(at)
					ui.Segmented(v, t.Modes[:]...).Label(t.Who).Disabled(m.reporting.Get).OnChange(func() { m.tellProblems("mode", problemModes[v.Peek()]) })
				})
			})
			ui.Show(func() bool { return m.Problems.Get().Failed > 0 }, func() {
				ui.Text(t.Failed).Style(small, s.TextColor(amber), s.Padding(0, 16, 12, 16))
			})
			ui.Show(func() bool { return len(waiting()) > 0 }, func() {
				line()
				setting(func() string { return t.Waiting(len(waiting())) }, t.Public, func() {
					ui.Show(func() bool { return m.Problems.Get().Mode != desk.ProblemsLocal }, func() {
						button(t.SendAll, nil, primary, func() { m.tellProblems("send", "all") }).Disabled(m.reporting.Get)
					})
				})
				ui.For(waiting, func(x desk.Problem) string { return x.ID }, func(x desk.Problem) { m.problem(x) })
			})
		})
	})
}

func (m *Model) problem(was desk.Problem) {
	t := m.T.Problems
	now := func() desk.Problem {
		for _, x := range m.Problems.Get().Drafts {
			if x.ID == was.ID {
				return x
			}
		}
		return was
	}
	open := ui.NewSignal(false)
	line()
	ui.Column().Style(s.Padding(10, 16), s.Gap(8)).Children(func() {
		ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
			ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(2)).Children(func() {
				ui.Text(was.Title).Style(strong)
				ui.Text(func() string { x := now(); return t.About(x.Times, x.Same) }).Style(small)
				ui.Show(func() bool { return now().Private }, func() { ui.Text(t.Private).Style(small, s.TextColor(amber)) })
			})
			button(func() string {
				if open.Get() {
					return t.Less
				}
				return t.Look
			}, nil, bare, func() { open.Set(!open.Peek()) }).Label(t.Look + " " + was.Title)
			ui.Show(func() bool { return m.Problems.Get().Mode != desk.ProblemsLocal }, func() {
				button(t.Send, nil, plain, func() { m.tellProblems("send", was.ID) }).Label(t.Send + " " + was.Title).Disabled(m.reporting.Get)
			})
			iconButton(icons.X, t.Drop+" "+was.Title, func() { m.tellProblems("drop", was.ID) }).Disabled(m.reporting.Get)
		})
		ui.Show(open.Get, func() {
			ui.Column().Style(s.Padding(10, 14), s.Radius(10), s.Background(quiet)).Children(func() {
				ui.Text(was.Body).Style(normal).Selectable()
			})
		})
	})
}

// problemLine is one sentence in the daily report, for those the user sends.
func (m *Model) problemLine() {
	t := m.T.Problems
	n := func() int { x := m.Problems.Get(); return len(x.Waiting()) }
	ui.Show(func() bool { return n() > 0 && m.Problems.Get().Mode == desk.ProblemsAsk }, func() {
		ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(quiet), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Text(func() string { return t.Daily(n()) }).Style(small, s.Grow(1), s.MinWidth(0))
			button(t.Look, nil, bare, func() { m.Go(pageSettings) }).Label(t.Title)
		})
	})
}
