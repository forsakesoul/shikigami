package view

import (
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func deciders(x desk.Delegate) string {
	var names []string
	for _, p := range x.People {
		names = append(names, p.Name)
	}
	return strings.Join(names, ", ")
}

// scopeOf says where they decide.
func (m *Model) scopeOf(x desk.Delegate) string {
	name := m.T.ScopeName(x.Scope, x.Name)
	if x.Direct {
		name = m.T.ScopeName("direct", x.Name)
	}
	if x.App != "" {
		return m.appName(x.App) + " · " + name
	}
	return name
}

// saidBy says who suggested it, and when the user agreed.
func (m *Model) saidBy(x desk.Delegate) string {
	by, at := "", ""
	if x.By != "" {
		by = m.T.InForce.Agreed(x.By)
	}
	if !x.At.IsZero() {
		at = m.T.Dates.Day(x.At.Local())
	}
	return dotted(by, at)
}

// delegateSection has the people who decide for the user. A session suggests
// them; only the user's yes to the whole question sets them.
func (m *Model) delegateSection() {
	t, at := m.T, m.snap.Get
	key := func(x desk.Delegate) string { return x.ID + " " + deciders(x) }
	of := func(id string) desk.Delegate {
		return find(at().Delegates, func(x desk.Delegate) bool { return x.ID == id })
	}
	ui.Show(func() bool { return at().Delegates != nil }, func() {
		section(t.DelegateSection, func() {
			ui.For(func() []desk.Delegate { return at().Suggested }, key, func(x desk.Delegate) {
				between(func() bool { l := at().Suggested; return len(l) == 0 || l[0].ID == x.ID })
				setting(m.scopeOf(x)+": "+deciders(x), t.SuggestedBy(x.From), func() {
					button(t.NotThem, nil, plain, func() { m.Do(desk.Action{Do: desk.Dismiss, ID: x.ID}) }).Disabled(m.locked)
					button(t.LookAt, nil, primary, func() { m.Do(desk.Action{Do: desk.Appoint, ID: x.ID, Name: deciders(x)}) }).Disabled(m.locked)
				})
			})
			ui.For(func() []desk.Delegate { return at().Delegates }, key, func(x desk.Delegate) {
				between(func() bool { l := at().Delegates; return len(at().Suggested) == 0 && (len(l) == 0 || l[0].ID == x.ID) })
				ui.Row().Style(row).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(8)).Children(func() {
						ui.Column().Style(s.Gap(1)).Children(func() {
							ui.Text(m.scopeOf(x)).Style(strong)
							if by := m.saidBy(x); by != "" {
								ui.Text(by).Style(small)
							}
						})
						ui.Row().Style(s.Wrap(true), s.Gap(8)).Children(func() {
							for _, p := range x.People {
								m.decider(x, p)
							}
						})
					})
					button(t.EndIt, nil, danger, func() { m.Do(desk.Action{Do: desk.Unappoint, ID: x.ID, Name: deciders(x)}) }).Label(t.EndIt + " " + m.scopeOf(x)).Disabled(m.locked)
				})
				if x.App != "" {
					return // there, what is high-risk always comes to the user
				}
				setting(t.GraveToo, t.GraveSub, func() {
					m.toggle(t.GraveToo+" "+m.scopeOf(x), func() bool { return of(x.ID).Grave }, func(on bool) {
						do := desk.Ungrave
						if on {
							do = desk.Grave
						}
						m.Do(desk.Action{Do: do, ID: x.ID, Name: deciders(x)})
					})
				})
			})
			ui.Show(func() bool { return len(at().Delegates)+len(at().Suggested) == 0 }, func() {
				ui.Row().Style(row).Children(func() { ui.Text(t.NoDelegates).Style(small) })
			})
			ui.Show(func() bool { n := at().Notify; return len(at().Delegates) > 0 && n != nil && n.From != n.To }, func() {
				line()
				ui.Text(func() string {
					n := at().Notify
					if n == nil {
						return ""
					}
					return t.InForce.NotNow(t.InForce.Hours(n.From, n.To))
				}).Style(small, s.Padding(10, 16))
			})
		})
	})
}

// decider is one of them, with the button that takes them off when there are
// others.
func (m *Model) decider(x desk.Delegate, p desk.Decider) {
	ui.Row().Style(s.Gap(6), s.Height(30), s.Padding(0, 8, 0, 5), s.Radius(15), s.Background(quiet), s.NoShrink(true)).Children(func() {
		m.portrait(p.ID, p.Name, false, 20)
		ui.Text(p.Name).Style(s.FontSize(12), s.NoWrap(true))
		if len(x.People) > 1 {
			iconButton(icons.X, m.T.Remove+" "+p.Name, func() { m.Do(desk.Action{Do: desk.Unappoint, ID: x.ID, Person: p.ID, Name: p.Name}) }).Disabled(m.locked).
				Style(s.Width(24), s.Height(24), s.Radius(12))
		}
	})
}
