package view

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/egoist/mygo"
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
			m.item("backup", func() {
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
						if l.Moved {
							note += m.T.Space + t.Moved
							if p := l.People; p.All > 0 {
								note += m.T.Space + t.People(p.Met, p.All, p.Busy)
							}
						}
						if l.Failed {
							note += m.T.Space + t.Partly
						}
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
			line()
			m.item("copy", func() {
				setting(t.File, t.FileSub, func() {
					ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
						button(t.Open, nil, plain, m.openCopy).Disabled(m.locked)
						button(t.Save, nil, plain, m.saveCopy).Disabled(m.locked)
					})
				})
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

// packing is a file that waits for its password.
type packing struct {
	save bool
	path string
}

// leastPassword is what the service takes at least.
const leastPassword = 8

// Both are replaced in tests.
var (
	copyFrom = func(title, kind string) string {
		got, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Message: title, Filters: []mygo.FileFilter{{Name: kind, Extensions: []string{"sgbackup"}}}})
		if err != nil || len(got) == 0 {
			return ""
		}
		return got[0]
	}
	copyTo = func(title, kind, name string) string {
		got, err := mygo.Dialog.Save(mygo.SaveDialogOptions{Message: title, DefaultPath: name, Filters: []mygo.FileFilter{{Name: kind, Extensions: []string{"sgbackup"}}}})
		if err != nil {
			return ""
		}
		return got
	}
)

func (m *Model) openCopy() {
	if !m.here() {
		return
	}
	t := m.T.Backup
	go func() {
		if path := copyFrom(t.OpenTitle, t.Kind); path != "" {
			m.post(func() { m.packing.Set(&packing{path: path}) })
		}
	}()
}

func (m *Model) saveCopy() {
	if !m.here() {
		return
	}
	t, name := m.T.Backup, "shikigami-"+m.now.Peek().Local().Format("2006-01-02")+".sgbackup"
	go func() {
		if path := copyTo(t.SaveTitle, t.Kind, name); path != "" {
			m.post(func() { m.packing.Set(&packing{save: true, path: path}) })
		}
	}()
}

// packed asks for the password. It goes to the service on this Mac and is
// forgotten with the dialog.
func (m *Model) packed() {
	ui.DialogFor(m.packing, func(p *packing, panel ui.Element) {
		t := m.T.Backup
		title, sub, act := t.OpenTitle, t.OpenSub, desk.OpenCopy
		if p.save {
			title, sub, act = t.SaveTitle, t.SaveSub, desk.SaveCopy
		}
		panel.Label(title).Style(s.Width(440), s.Padding(24), s.Gap(8), s.Radius(14))
		ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.LineHeight(1.45))
		ui.Text(sub).Style(normal, s.TextColor(s.Palette.TextMuted))
		word, again, trouble, busy := ui.NewSignal(""), ui.NewSignal(""), ui.NewSignal(""), ui.NewSignal(false)
		send := func() {
			switch {
			case busy.Peek() || word.Peek() == "":
				return
			case p.save && utf8.RuneCountInString(word.Peek()) < leastPassword:
				trouble.Set(t.Short)
				return
			case p.save && word.Peek() != again.Peek():
				trouble.Set(t.Differ)
				return
			}
			trouble.Set("")
			busy.Set(true)
			a := desk.Action{Do: act, ID: p.path, Text: word.Peek()}
			go func() {
				q, err := m.svc.Do(context.Background(), a)
				a.Text = ""
				m.post(func() {
					busy.Set(false)
					if m.packing.Peek() != p {
						return // closed meanwhile
					}
					if err != nil {
						trouble.Set(m.copyTrouble(err))
						return
					}
					m.packing.Set(nil)
					if q != nil {
						q.Action.Text = ""
						m.agreed = false
						m.question.Set(q)
						return
					}
					m.done(a)
				})
			}()
		}
		field := func(v *ui.Signal[string], label string) ui.Element {
			return ui.TextInput(v).Password(true).Placeholder(label).OnSubmit(send).Label(label).Style(s.Width(s.Fill), s.Height(34), s.FontSize(13))
		}
		field(word, t.Password).Focus()
		if p.save {
			field(again, t.Again)
		}
		ui.Show(func() bool { return trouble.Get() != "" }, func() { ui.Text(trouble).Style(small, s.TextColor(amber)) })
		ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(12, 0, 0, 0)).Children(func() {
			button(m.T.Cancel, nil, plain, func() { m.packing.Set(nil) })
			label := t.Next
			if p.save {
				label = t.Save
			}
			button(label, nil, primary, send).Disabled(func() bool { return busy.Get() || word.Get() == "" })
		})
	})
}

func (m *Model) copyTrouble(err error) string {
	t := m.T.Backup
	switch {
	case errors.Is(err, desk.ErrPassword):
		return t.Wrong
	case errors.Is(err, desk.ErrFile):
		return t.NoFile
	case errors.Is(err, desk.ErrNewer):
		return t.Newer
	}
	return m.explained(err)
}

// bringCopy is for the first use on a new Mac.
func (m *Model) bringCopy() {
	t := m.T.Backup
	ui.Show(func() bool { return m.snap.Get().Backup != nil }, func() {
		ui.Row().Style(s.Justify(s.Center)).Children(func() { button(t.Bring, nil, bare, m.openCopy).Disabled(m.locked) })
	})
}
