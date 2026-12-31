package view

import (
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const (
	groupsShown = 12
	mostPasted  = 60_000
)

// pickNotes is replaced in tests.
var pickNotes = func(title string, folder bool) string {
	o := mygo.OpenDialogOptions{Message: title, Directory: folder}
	if !folder {
		o.Filters = []mygo.FileFilter{{Name: "ZIP, JSON", Extensions: []string{"zip", "json"}}}
	}
	got, err := mygo.Dialog.Open(o)
	if err != nil || len(got) == 0 {
		return ""
	}
	return got[0]
}

func (m *Model) bring(v desk.Verb, text string) func() {
	return func() { m.Do(desk.Action{Do: v, Text: text}) }
}

// imports are the way to bring in what other AIs know, and those that were made.
func (m *Model) imports(x desk.Notes) {
	t := m.T.Bring
	if x.Ended != nil {
		line()
		ui.Row().Style(row).Children(func() {
			ui.Icon(icons.CircleCheck).Style(s.Width(16), s.Height(16), s.TextColor(green), s.NoShrink(true))
			said := t.Added(x.Ended.Added)
			if x.Ended.Added == 0 {
				said = t.Removed(x.Ended.Removed)
			}
			if x.Ended.Left > 0 {
				said = dotted(said, t.Left(x.Ended.Left))
			}
			if n := len(x.Ended.Kept); n > 0 {
				names := strings.Join(x.Ended.Kept[:min(n, 5)], " · ")
				if n > 5 {
					names += " …"
				}
				said += m.T.Space + t.Kept(names)
			}
			ui.Text(said).Style(normal, s.Grow(1), s.MinWidth(0))
			button(m.T.Notes.Close, nil, bare, m.press(desk.NotesCalm, "", "")).Disabled(m.locked)
		})
	}
	if x.Import != nil {
		return
	}
	line()
	setting(t.Title, t.Sub, func() {
		button(t.Go, nil, plain, m.bring(desk.BringLook, "")).Label(t.Go + " " + t.Title).Disabled(func() bool { return m.locked.Get() || x.Doing != "" })
	})
	for _, b := range x.Batches {
		when := b.ID
		if at, err := time.ParseInLocation("20060102-150405", b.ID, time.Local); err == nil {
			when = at.Format("01-02 15:04")
		}
		line()
		ui.Row().Style(row).Children(func() {
			ui.Text(t.Batch(when, b.Count)).Style(normal, digits, s.Grow(1), s.MinWidth(0))
			button(t.Undo, icons.RotateCcw, bare, m.bring(desk.BringUndo, b.ID)).Label(t.Undo + " " + when).Disabled(func() bool { return m.locked.Get() || x.Doing != "" })
		})
	}
}

// bringing is the card for it, below that of the notes.
func (m *Model) bringing(x desk.Notes) {
	if x.Import == nil {
		return
	}
	section(m.T.Bring.Title, func() {
		if x.Import.Read {
			m.bringWhat(*x.Import, x.Doing != "")
		} else {
			m.bringFrom(*x.Import, x.Doing != "")
		}
	})
}

func (m *Model) bringFrom(x desk.NotesImport, busy bool) {
	t := m.T.Bring
	off := func() bool { return busy || m.locked.Get() }
	sub, any := t.AskSub, false
	if len(x.Sources) == 0 {
		sub = t.None
	}
	setting(t.Ask, sub, func() { button(t.NotNow, nil, bare, m.bring(desk.BringShut, "")).Disabled(off) })
	for _, src := range x.Sources {
		any = any || src.On
		line()
		ui.Row().Style(row).Children(func() {
			on := ui.NewSignal(src.On)
			name := dotted(t.Kinds[src.Kind], src.Name)
			ui.Checkbox(on, "").Label(name).Disabled(off).OnChange(m.bring(desk.BringFrom, src.ID))
			ui.Text(name).Style(strong, s.MinWidth(0), oneLine)
			ui.Spacer()
			if src.Kind != "web" && src.Kind != "paste" {
				ui.Text(t.Files(src.Count)).Style(small, digits, s.NoShrink(true))
			}
		})
	}
	pasting, draft := ui.NewSignal(false), ui.NewSignal("")
	pick := func(title string, folder bool, v desk.Verb) func() {
		return func() {
			if !m.here() {
				return
			}
			go func() {
				if path := pickNotes(title, folder); path != "" {
					m.post(m.bring(v, path))
				}
			}()
		}
	}
	line()
	ui.Row().Style(row, s.Gap(8)).Children(func() {
		button(t.Folder, nil, plain, pick(t.PickFolder, true, desk.BringFolder)).Disabled(off)
		button(t.Web, nil, plain, pick(t.PickWeb, false, desk.BringWeb)).Disabled(off)
		button(t.Paste, nil, plain, func() { pasting.Update(func(v bool) bool { return !v }) }).Disabled(off)
		ui.Spacer()
		if any {
			button(t.Read, nil, primary, m.bring(desk.BringRead, "")).Disabled(off)
		}
	})
	ui.Show(pasting.Get, func() {
		ui.Column().Style(s.Gap(8), s.Padding(0, 16, 14, 16)).Children(func() {
			ui.TextArea(draft).Lines(4, 12).Placeholder(t.PasteHint).Label(t.PasteHint).Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13))
			ui.Row().Style(s.Gap(8), s.Justify(s.End)).Children(func() {
				ui.Show(func() bool { return tooMuch(draft.Get()) }, func() { ui.Text(t.TooLong).Style(small, s.TextColor(amber)) })
				button(t.Add, nil, plain, func() { m.bring(desk.BringPaste, draft.Peek())() }).Disabled(func() bool { return off() || strings.TrimSpace(draft.Get()) == "" || tooMuch(draft.Get()) })
			})
		})
	})
}

// tooMuch counts as the service does, in UTF-16.
func tooMuch(text string) bool {
	n := 0
	for _, r := range text {
		n++
		if r > 0xffff && r != utf8.RuneError {
			n++
		}
	}
	return n > mostPasted
}

func (m *Model) bringWhat(x desk.NotesImport, busy bool) {
	t := m.T.Bring
	off := func() bool { return busy || m.locked.Get() }
	setting(t.Look, t.LookSub, func() { button(t.NotNow, nil, bare, m.bring(desk.BringShut, "")).Disabled(off) })
	every := ui.NewSignal(false)
	group := func(g desk.NotesGroup) {
		open := x.Open == g.ID
		line()
		ui.Row().Style(row).Children(func() {
			on := ui.NewSignal(g.On > 0)
			name := dotted(g.Name, t.Kinds[g.Kind])
			ui.Checkbox(on, "").Label(name).Disabled(off).OnChange(m.bring(desk.BringGroup, g.ID))
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
				ui.Text(name).Style(strong, oneLine)
				ui.Text(t.Of(g.On, g.Count)).Style(small, digits)
			})
			if open && g.On < g.Count {
				button(t.All, nil, bare, m.bring(desk.BringAll, g.ID)).Label(t.All + " " + name).Disabled(off)
			}
			label := t.Show
			if open {
				label = t.Hide
			}
			button(label, nil, plain, m.bring(desk.BringOpen, g.ID)).Label(label + " " + name).Disabled(off)
		})
		if !open {
			return
		}
		ui.Column().Style(s.Padding(0, 16, 12, 44), s.Gap(8)).Children(func() {
			for _, e := range x.Entries {
				ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
					on := ui.NewSignal(e.On)
					ui.Checkbox(on, "").Label(e.Title).Disabled(off).OnChange(m.bring(desk.BringOne, e.ID))
					ui.Text(e.Title).Style(normal, s.Grow(1), s.MinWidth(0), oneLine)
					if why := t.Whys[e.Why]; why != "" {
						pill(why, toneQuiet)
					}
				})
			}
			if n := g.Count - len(x.Entries); n > 0 {
				ui.Text("+ "+strconv.Itoa(n)).Style(small, digits)
			}
		})
	}
	for i, g := range x.Groups {
		if i < groupsShown {
			group(g)
		}
	}
	if n := len(x.Groups) - groupsShown; n > 0 {
		ui.DynamicOn(every.Get, func(all bool) {
			if !all {
				line()
				ui.Row().Style(row).Children(func() { button(t.More(n), icons.ChevronDown, bare, func() { every.Set(true) }) })
				return
			}
			for _, g := range x.Groups[groupsShown:] {
				group(g)
			}
		})
		if i := strings.TrimSpace(x.Open); i != "" { // the open one may be among those
			for _, g := range x.Groups[groupsShown:] {
				if g.ID == x.Open {
					every.Set(true)
				}
			}
		}
	}
	if len(x.Conflicts) > 0 {
		line()
		setting(t.Same, t.SameSub, func() {})
		for _, c := range x.Conflicts {
			line()
			m.bringSame(c, off)
		}
	}
	var said []string
	for _, y := range []struct {
		n   int
		say func(int) string
	}{{x.Merged, t.Merged}, {x.Already, t.Already}, {x.Long, t.Long}} {
		if y.n > 0 {
			said = append(said, y.say(y.n))
		}
	}
	lost := func(l []desk.NotesLost, say func(int) string) {
		n, from := 0, []string{}
		for _, y := range l {
			n += y.Count
			from = append(from, y.From)
		}
		if n > 0 {
			ui.Text(say(n) + "\n" + strings.Join(from[:min(len(from), 8)], "\n") + map[bool]string{true: "\n…"}[len(from) > 8]).Style(small).Selectable()
		}
	}
	if len(said) > 0 || len(x.Secrets) > 0 || len(x.Personal) > 0 {
		line()
		ui.Column().Style(s.Gap(6), s.Padding(12, 16)).Children(func() {
			if len(said) > 0 {
				ui.Text(dotted(said...)).Style(small)
			}
			lost(x.Secrets, t.Secrets)
			lost(x.Personal, t.Personal)
		})
	}
	line()
	ui.Row().Style(row, s.Justify(s.End), s.Gap(8)).Children(func() {
		button(t.Back, nil, plain, m.bring(desk.BringBack, "")).Disabled(off)
		button(t.Take(x.Ticked), nil, primary, func() { m.Do(desk.Action{Do: desk.BringTake, Name: strconv.Itoa(x.Ticked)}) }).Disabled(func() bool { return off() || x.Ticked == 0 })
	})
}

// bringSame shows a note beside the one of the same name, for the user to choose.
func (m *Model) bringSame(c desk.NotesConflict, off func() bool) {
	t := m.T.Bring
	ui.Column().Style(s.Gap(8), s.Padding(12, 16)).Children(func() {
		ui.Text(c.Title).Style(strong)
		ui.Row().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
			for _, y := range [][2]string{{t.Mine, c.Old}, {t.Theirs, c.New}} {
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(2)).Children(func() {
					caption(y[0])
					ui.Text(y[1]).Style(small)
				})
			}
		})
		picks := []string{"old", "new", "both"}
		at := 0
		for i, p := range picks {
			if p == c.Pick {
				at = i
			}
		}
		v := ui.NewSignal(at)
		ui.Segmented(v, t.Picks["old"], t.Picks["new"], t.Picks["both"]).Label(c.Title).Disabled(off).OnChange(func() { m.bring(desk.BringPick, c.ID+":"+picks[v.Peek()])() })
	})
}
