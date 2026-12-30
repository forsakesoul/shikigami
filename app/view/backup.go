package view

import (
	"fmt"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// backupSection is one line with the newest copy, and all of them with a way
// back once it is pressed.
func (m *Model) backupSection() {
	t := m.T.Backup
	ui.Show(func() bool { return m.snap.Get().Backup != nil }, func() {
		section(t.Title, func() {
			ui.DynamicOn(func() string {
				x := m.snap.Get().Backup
				if x == nil {
					return ""
				}
				last := ""
				if x.Last != nil {
					last = fmt.Sprint(*x.Last)
				}
				return fmt.Sprint(x.Failed, x.List, last)
			}, func(string) {
				x := ui.Untrack(m.snap.Get).Backup
				if x == nil {
					return
				}
				if l := x.Last; l != nil {
					note := t.Went(l.To.Local().Format("01-02 15:04"))
					if len(l.Other) > 0 {
						note += m.T.Space + t.Other(strings.Join(l.Other, ", "))
					}
					ui.Text(note).Style(small, s.Padding(14, 16)).Selectable()
					line()
				}
				if len(x.List) == 0 {
					setting(t.Daily, t.None, func() {})
				} else {
					ago := m.ago(x.List[0].At)
					m.fold("backup", t.Daily, func() {}, func() string { return t.Newest(ago()) }, nil, "", func() {
						ui.Column().Style(s.Gap(10)).Children(func() {
							ui.Text(t.Goes).Style(small)
							ui.Text(t.Stays).Style(small)
							for _, c := range x.List {
								m.copyRow(c)
							}
						})
					})
				}
				if x.Failed {
					ui.Text(t.Failed).Style(small, s.TextColor(amber), s.Padding(0, 16, 14, 16))
				}
			})
		})
	})
}

func (m *Model) copyRow(c desk.Copy) {
	t := m.T.Backup
	when, why := c.At.Local().Format("01-02 15:04"), t.Whys[c.Why]
	if c.Version != "" {
		why += " · " + c.Version
	}
	if c.Gaps {
		why += " · " + t.Gaps
	}
	if c.Newer {
		why += " · " + t.Newer
	}
	ui.Row().Style(s.Gap(12)).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(when).Style(normal, digits)
			ui.Text(why).Style(small)
		})
		button(t.Back, nil, plain, func() { m.Do(desk.Action{Do: desk.GoBack, ID: c.ID, Name: when}) }).Label(t.Back + " " + when).Disabled(func() bool { return c.Newer || m.locked.Get() })
	})
}
