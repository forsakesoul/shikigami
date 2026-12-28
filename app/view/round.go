package view

import (
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// round is never nil, as mailbox.
func (m *Model) round() desk.Round {
	if r := m.mailbox().Round; r != nil {
		return *r
	}
	return desk.Round{}
}

func (m *Model) hasRound() bool { return m.mailbox().Round != nil && !onPhone }

// goThrough is the one button for it: it starts, stops, or starts again.
func (m *Model) goThrough() {
	t := m.T.Round
	ui.DynamicOn(func() bool { return m.round().Running }, func(running bool) {
		if running {
			button(t.Stop, icons.X, plain, m.press(desk.MailStop, "", "")).Disabled(m.locked)
			return
		}
		button(func() string {
			if m.round().Last.IsZero() {
				return t.Start
			}
			return t.Again
		}, icons.Eye, primary, m.press(desk.MailRound, "", "")).Disabled(m.locked)
	})
}

// standing says how far it is, or how the last one went.
func (m *Model) standing() string {
	t, r := m.T.Round, m.round()
	switch {
	case r.Running && r.Total == 0:
		return t.Starting
	case r.Running:
		return t.Going(r.Done, r.Total)
	case r.Last.IsZero():
		return ""
	case r.Stopped:
		return dotted(t.Stopped(m.ago(r.Last)()), t.Read(r.Read))
	}
	held := ""
	if r.Withheld > 0 {
		held = t.Withheld(r.Withheld)
	}
	return dotted(t.Last(m.ago(r.Last)()), t.Read(r.Read), held)
}

// findings is the state of the round and the mails that need the user.
func (m *Model) findings() {
	t := m.T.Round
	of := func() []desk.Finding { return m.round().Items }
	ui.DynamicOn(func() string { return m.round().Trouble }, func(why string) {
		if why == "" {
			return
		}
		ask := t.Asks[why]
		ui.Row().Style(s.Padding(12, 14), s.Gap(10), s.Radius(10), s.Background(amberTint), s.Align(s.Start), s.NoShrink(true)).Children(func() {
			ui.Icon(icons.CircleAlert).Style(s.Width(16), s.Height(16), s.TextColor(amber), s.NoShrink(true), s.Margin(1, 0, 0, 0))
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(8)).Children(func() {
				ui.Text(t.Because(why)).Style(small, s.TextColor(s.Palette.Text))
				if ask != "" {
					ui.Row().Style(s.Gap(10)).Children(func() {
						ui.Text(ask).Style(strong, s.Grow(1), s.MinWidth(0)).Selectable()
						button(t.CopyAsk, icons.Copy, plain, func() { m.copy(ask) })
					})
				}
			})
			if why == "service" {
				button(m.T.Home, nil, plain, func() { m.Go(pageHome) })
			}
		})
	})
	ui.Show(func() bool { return m.round().Running || (len(of()) > 0 && !m.round().Last.IsZero()) }, func() {
		ui.Row().Style(s.Gap(10), s.Padding(0, 4), s.NoShrink(true)).Children(func() {
			ui.Show(func() bool { return m.round().Running }, func() { ui.Spinner().Style(s.Width(14), s.Height(14), s.NoShrink(true)) })
			ui.Text(m.standing).Style(small, s.Grow(1), s.MinWidth(0))
		})
	})
	ui.Show(func() bool { r := m.round(); return !r.Running && (r.More || len(r.Unread) > 0) }, func() {
		ui.Column().Style(s.Gap(4), s.Padding(0, 4), s.NoShrink(true)).Children(func() {
			ui.Show(func() bool { return m.round().More }, func() { ui.Text(t.More).Style(small, s.TextColor(amber)) })
			ui.Show(func() bool { return len(m.round().Unread) > 0 }, func() {
				ui.Text(func() string { return t.Unread(strings.Join(m.round().Unread, ", ")) }).Style(small, s.TextColor(amber))
			})
		})
	})
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			section(func() string { return dotted(t.Title, itoa(len(of()))) }, func() {
				ui.For(of, func(x desk.Finding) string { return x.ID }, func(x desk.Finding) {
					between(func() bool { l := of(); return len(l) == 0 || l[0].ID == x.ID })
					m.needs(x)
				})
			})
			ui.Text(t.Sub).Style(small, s.Padding(0, 4))
		})
	})
}

func (m *Model) needs(x desk.Finding) {
	t := m.T.Round
	open := ui.NewSignal(false)
	look := map[string]tone{"reply": toneAccent, "due": toneWait}[x.Kind]
	if look == (tone{}) {
		look = toneQuiet
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		face(x.Who, false, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
			ui.Row().Style(s.Gap(8)).Children(func() {
				ui.Text(x.Who).Style(strong, oneLine)
				pill(t.Kinds[x.Kind], look)
				if day, err := time.Parse(time.DateOnly, x.Due); err == nil {
					ui.Text(t.Due(day)).Style(small, s.TextColor(amber), s.NoWrap(true), s.NoShrink(true))
				}
			})
			ui.Text(x.What).Style(normal)
			ui.Text(x.Why).Style(small)
			ui.Text(func() string {
				subject := x.Subject
				if subject == "" {
					subject = m.T.NoSubject
				}
				return dotted(subject, m.ago(x.At)(), x.Address, x.Account)
			}).Style(small, oneLine)
			if x.Withheld {
				ui.Text(t.NoText).Style(small, s.TextColor(amber))
			}
			if x.Draft != "" {
				ui.Show(open.Get, func() {
					ui.Column().Style(s.Gap(8), s.Margin(6, 0, 0, 0), s.Padding(10, 12), s.Radius(8), s.Background(quiet)).Children(func() {
						ui.Text(x.Draft).Style(normal).Selectable()
						ui.Row().Style(s.Gap(10)).Children(func() {
							ui.Text(func() string {
								if strings.ContainsAny(x.Draft, "[［") {
									return t.DraftSub
								}
								return ""
							}).Style(small, s.Grow(1), s.MinWidth(0))
							button(t.CopyDraft, icons.Copy, plain, func() { m.copy(x.Draft) }).Label(t.CopyDraft + " " + x.Who)
						})
					})
				})
			}
		})
		ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			if x.Draft != "" {
				button(func() string {
					if open.Get() {
						return t.Hide
					}
					return t.Draft
				}, icons.PencilLine, bare, func() { open.Set(!open.Peek()) }).Label(t.Draft + " " + x.Who)
			}
			button(t.Dismiss, nil, plain, m.press(desk.MailDismiss, x.ID, x.Who)).Label(t.Dismiss + " " + x.Who).Disabled(m.locked)
		})
	})
}
