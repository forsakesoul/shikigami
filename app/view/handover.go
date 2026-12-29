package view

import (
	"encoding/json"
	"fmt"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// handing is the row on the Overview that leads to the note for a leave. A
// phone does not get it.
func (m *Model) handing() {
	ui.DynamicOn(func() string { return fmt.Sprintf("%+v", m.snap.Get().Handover) }, func(string) {
		x, t := ui.Untrack(m.snap.Get).Handover, m.T.Handover
		if x == nil {
			return
		}
		sub := t.Ready
		switch {
		case x.State == "making":
			sub = t.MakingSub
		case x.State == "failed":
			sub = t.Failed
		case len(x.People)+len(x.Rest) == 0:
			sub = t.Nothing
		case allSent(x):
			sub = t.Sent
		}
		section(t.Title, func() {
			setting(sub, m.portions(x), func() { button(t.Look, nil, plain, func() { m.Go(pageHandover) }).Label(t.Look + " " + t.Title) })
		})
	})
}

func allSent(x *desk.Handover) bool {
	for _, p := range x.People {
		if p.Sent.IsZero() {
			return false
		}
	}
	return len(x.People) > 0
}

func (m *Model) portions(x *desk.Handover) string {
	var out []string
	for _, p := range x.People {
		out = append(out, m.T.Handover.Part(p.Name, len(p.Pieces)))
	}
	return strings.Join(out, "  ")
}

// handover is the page of the note: each person's part, what nobody gets, and
// the button that sends one part after the whole text was shown.
func (m *Model) handover() {
	t, editing := m.T.Handover, ui.NewSignal("")
	column(t.Title, func() { button(t.Back, nil, bare, func() { m.Go(pageHome) }) })
	sheet(func() {
		ui.DynamicOn(func() string { return editing.Get() + fmt.Sprintf("%+v", m.snap.Get().Handover) }, func(string) {
			x := ui.Untrack(m.snap.Get).Handover
			again := func() {
				button(t.Again, nil, plain, func() { m.Do(desk.Action{Do: desk.HandMake}) }).Disabled(m.locked)
			}
			switch {
			case x == nil:
				ui.Text(t.Nothing).Style(small)
				return
			case x.State == "making":
				ui.Column().Style(card).Children(func() { setting(t.Making, t.MakingSub, func() {}) })
				return
			case x.State == "failed":
				why := m.T.Dates.Because(x.Why)
				if why == "" {
					why = m.T.Dates.Because("failed")
				}
				ui.Column().Style(card).Children(func() { setting(t.Failed, m.ai(why), again) })
				return
			}
			sent := false
			for _, p := range x.People {
				sent = sent || p.Unsure || !p.Sent.IsZero()
			}
			ui.Row().Style(s.Gap(16)).Children(func() {
				ui.Text(dotted(x.Days, t.Sub)).Style(small, s.Grow(1), s.MinWidth(0))
				if !sent {
					again()
				}
			})
			if len(x.People)+len(x.Rest) == 0 {
				ui.Text(t.Nothing).Style(small)
			}
			for _, p := range x.People {
				fixed := p.Unsure || !p.Sent.IsZero()
				section(t.Part(p.Name, len(p.Pieces)), func() {
					for i, y := range p.Pieces {
						if i > 0 {
							line()
						}
						m.piece(y, i+1, editing, fixed, nil)
					}
					line()
					ui.Row().Style(row).Children(func() {
						note := ""
						if p.Unsure {
							note = t.Unsure
						}
						ui.Text(note).Style(small, s.Grow(1), s.MinWidth(0))
						if !p.Sent.IsZero() {
							pill(t.Sent, toneGood)
							return
						}
						button(t.Send(p.Name), icons.Send, primary, m.press(desk.HandSend, p.ID, p.Name)).Disabled(func() bool { return m.locked.Get() || editing.Get() != "" })
					})
				})
			}
			if len(x.Rest) > 0 {
				section(t.Rest, func() {
					ui.Text(t.RestSub).Style(small, s.Padding(10, 16, 0, 16))
					var free []desk.Heir
					for _, h := range x.Choices {
						taken := false
						for _, p := range x.People {
							taken = taken || p.ID == h.ID && (p.Unsure || !p.Sent.IsZero())
						}
						if !taken {
							free = append(free, h)
						}
					}
					for i, y := range x.Rest {
						if i > 0 {
							line()
						}
						m.piece(y, 0, editing, false, free)
					}
				})
			}
			if x.Missed > 0 {
				ui.Text(t.Missed(x.Missed)).Style(small)
			}
		})
	})
}

// piece is one matter: n is its number in a person's part, 0 for one that
// nobody gets and that may be given to one of these.
func (m *Model) piece(x desk.Piece, n int, editing *ui.Signal[string], fixed bool, give []desk.Heir) {
	t := m.T.Handover
	if ui.Untrack(editing.Get) == x.ID {
		m.rewrite(x, editing)
		return
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
			title := x.Title
			if n > 0 {
				title = fmt.Sprintf("%d. %s", n, title)
			}
			ui.Row().Style(s.Gap(8)).Children(func() {
				ui.Text(title).Style(strong, s.MinWidth(0))
				if x.Own {
					pill(t.Own, toneWait)
				}
			})
			said := func(what, text string) {
				if text != "" {
					ui.Text(what + t.Colon + text).Style(small).Selectable()
				}
			}
			project := x.Project
			if x.Unclear {
				project = t.Unclear
			}
			if project != "" {
				ui.Text(project).Style(small)
			}
			said(t.Stands, x.Stands)
			if x.Own {
				ui.Text(t.OwnSub).Style(small)
			} else {
				said(t.May, x.May)
				said(t.Links, strings.Join(x.Links, " "))
			}
			if len(give) > 0 {
				ui.Row().Style(s.Gap(8), s.Margin(6, 0, 0, 0), s.Wrap(true)).Children(func() {
					for _, h := range give {
						button(t.Give(h.Name), nil, plain, func() { m.Do(desk.Action{Do: desk.HandTo, ID: x.ID, Name: x.Title, Text: h.ID}) }).Label(t.Give(h.Name) + " " + x.Title).Disabled(m.locked)
					}
				})
			}
		})
		if fixed {
			return
		}
		button(t.Edit, nil, bare, func() { editing.Set(x.ID) }).Label(t.Edit + " " + x.Title).Disabled(m.locked)
		if n > 0 {
			button(t.Keep, nil, bare, m.press(desk.HandTo, x.ID, x.Title)).Label(t.Keep + " " + x.Title).Disabled(m.locked)
		}
	})
}

func (m *Model) rewrite(x desk.Piece, editing *ui.Signal[string]) {
	t := m.T.Handover
	title, stands, may, links := ui.NewSignal(x.Title), ui.NewSignal(x.Stands), ui.NewSignal(x.May), ui.NewSignal(strings.Join(x.Links, " "))
	ui.Column().Style(s.Padding(12, 16), s.Gap(8)).Children(func() {
		field := func(label, hint string, v *ui.Signal[string]) {
			ui.Text(label).Style(small)
			ui.TextArea(v).Lines(1, 4).Placeholder(hint).Label(label).Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13))
		}
		field(t.Name, "", title)
		field(t.Stands, "", stands)
		field(t.May, "", may)
		field(t.Links, t.LinksHint, links)
		ui.Row().Style(s.Gap(8), s.Justify(s.End)).Children(func() {
			button(t.Cancel, nil, plain, func() { editing.Set("") })
			button(t.Save, nil, primary, func() {
				text, _ := json.Marshal(map[string]string{"title": title.Peek(), "stands": stands.Peek(), "may": may.Peek(), "links": links.Peek()})
				m.Do(desk.Action{Do: desk.HandEdit, ID: x.ID, Name: title.Peek(), Text: string(text)})
				editing.Set("")
			}).Disabled(func() bool { return m.locked.Get() || strings.TrimSpace(title.Get()) == "" })
		})
	})
}
