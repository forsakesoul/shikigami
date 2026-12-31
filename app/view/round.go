package view

import (
	"fmt"
	"maps"
	"slices"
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

func (m *Model) hasRound() bool { return m.mailbox().Round != nil && !m.narrow() }

// joinMail connects a mailbox. Then it asks whether to go through it now.
func (m *Model) joinMail() {
	m.steps.Set(&stepped{app: desk.MailApp, then: m.press(desk.MailRound, "", "")})
}

// unjoined tells that no mailbox is connected, and that this can be changed here.
func (m *Model) unjoined() bool { r := m.round(); return m.hasRound() && r.Joins && len(r.Boxes) == 0 }

// goThrough is the one button for it: it starts, stops, or starts again.
func (m *Model) goThrough() {
	t := m.T.Round
	type state struct{ running, choosing bool }
	ui.DynamicOn(func() state { return state{m.round().Running, len(m.ticked()) > 0} }, func(x state) {
		// The bar stays in sight however far down the ticks are.
		if x.choosing {
			ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
				button(t.Untick, nil, plain, func() { m.chosen.Set(map[string]bool{}) })
				button(func() string { return t.Together(len(m.ticked())) }, icons.SquareTerminal, primary, func() { m.work(ui.Untrack(m.ticked)) }).Disabled(m.locked)
			})
			return
		}
		if x.running {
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
	ui.DynamicOn(func() string {
		why := m.round().Trouble
		if m.unjoined() && (why == "no_cli" || why == "no_account") {
			return "" // the page has a button for it
		}
		return why
	}, func(why string) {
		if why == "" {
			return
		}
		ask := t.Asks[why]
		ui.Row().Style(s.Padding(10, 10, 10, 14), s.Gap(10), s.Radius(10), s.Background(amberTint), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Icon(icons.CircleAlert).Style(s.Width(16), s.Height(16), s.TextColor(amber), s.NoShrink(true))
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
				ui.Text(func() string { return m.ai(t.Because(why)) }).Style(small, s.TextColor(s.Palette.Text))
				if said := ui.Untrack(m.round).Said; why == "tool" && said != "" {
					ui.Text(said).Style(small).Selectable()
				}
				if ask != "" {
					ui.Text(func() string { return m.ai(ask) }).Style(strong).Selectable()
				}
			})
			if ask != "" {
				button(t.CopyAsk, icons.Copy, plain, func() { m.copy(ui.Untrack(func() string { return m.ai(ask) })) })
			}
			if why == "service" {
				button(m.T.Home, nil, plain, func() { m.Go(pageHome) })
			}
			iconButton(icons.X, m.T.Update.Close, m.press(desk.MailCalm, "", "")).Disabled(m.locked)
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
			ui.Box().Style(s.Padding(0, 4)).Children(func() { caption(func() string { return dotted(t.Title, itoa(len(of()))) }) })
			ui.For(func() []pile { return piles(of()) }, func(p pile) string { return p.id + "\n" + p.name }, m.pile)
			ui.Text(t.Sub).Style(small, s.Padding(0, 4))
		})
	})
}

// pile is a matter with its mails; the one without an ID has those that stand
// alone.
type pile struct {
	id, name string
	mails    []desk.Finding
}

// piles sorts the mails by matter, those of the newest mail first and what
// stands alone at the end. A matter with one mail left is none.
func piles(all []desk.Finding) []pile {
	count := map[string]int{}
	for _, x := range all {
		count[x.Group]++
	}
	var out []pile
	var alone []desk.Finding
	for _, x := range all {
		if x.Group == "" || count[x.Group] < 2 {
			alone = append(alone, x)
			continue
		}
		i := slices.IndexFunc(out, func(p pile) bool { return p.id == x.Group })
		if i < 0 {
			i = len(out)
			out = append(out, pile{id: x.Group, name: x.GroupName})
		}
		out[i].mails = append(out[i].mails, x)
	}
	if len(alone) > 0 {
		out = append(out, pile{mails: alone})
	}
	return out
}

func (m *Model) pile(p pile) {
	t := m.T.Round
	now := func() []desk.Finding {
		for _, x := range piles(m.round().Items) {
			if x.id == p.id {
				return x.mails
			}
		}
		return nil
	}
	ids := func() []string {
		var out []string
		for _, x := range now() {
			out = append(out, x.ID)
		}
		return out
	}
	ui.Column().Style(s.Gap(8), s.NoShrink(true), s.Margin(0, 0, 12, 0)).Children(func() {
		ui.Show(func() bool { return p.id != "" || len(piles(m.round().Items)) > 1 }, func() {
			ui.Row().Style(s.Gap(10), s.Padding(0, 4)).Children(func() {
				caption(func() string {
					if p.id == "" {
						return t.Alone
					}
					return dotted(p.name, itoa(len(now())))
				}).Style(s.Grow(1), s.MinWidth(0))
				if p.id != "" {
					ui.Show(func() bool { return m.round().Work || m.withoutRex() }, func() {
						button(func() string {
							if !slices.ContainsFunc(now(), func(x desk.Finding) bool { return !x.Working }) {
								return t.GoTo
							}
							return t.Together(len(now()))
						}, icons.SquareTerminal, plain, func() { m.work(ui.Untrack(ids)) }).Label(t.Work + " " + p.name).Disabled(m.locked)
					})
				}
			})
		})
		ui.Column().Style(card).Children(func() {
			ui.For(now, func(x desk.Finding) string { return fmt.Sprint(x.ID, x.Noted, x.Working) }, func(x desk.Finding) {
				between(func() bool { l := now(); return len(l) == 0 || l[0].ID == x.ID })
				m.needs(x)
			})
		})
	})
}

// ticked are the mails chosen that are still there.
func (m *Model) ticked() []string {
	on := m.chosen.Get()
	var out []string
	for _, x := range m.round().Items {
		if on[x.ID] {
			out = append(out, x.ID)
		}
	}
	return out
}

// work gives the mails to one session. Finding them takes some seconds.
func (m *Model) work(ids []string) {
	m.chosen.Set(map[string]bool{})
	m.say(ui.Toast{Title: m.T.Round.Opening})
	m.Do(desk.Action{Do: desk.MailWork, ID: strings.Join(ids, ",")})
}

// reads says whether that mail lies open.
func (m *Model) reads(id string) bool {
	o := m.round().Open
	return o != nil && o.ID == id
}

func (m *Model) needs(x desk.Finding) {
	t := m.T.Round
	open := ui.NewSignal(false)
	look := map[string]tone{"reply": toneAccent, "due": toneWait}[x.Kind]
	if look == (tone{}) {
		look = toneQuiet
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		ui.Show(func() bool { return m.round().Work || m.withoutRex() }, func() {
			on := ui.NewSignal(ui.Untrack(func() bool { return m.chosen.Get()[x.ID] }))
			ui.Watch(func() bool { return m.chosen.Get()[x.ID] }, func(v, _ bool) { on.Set(v) })
			ui.Checkbox(on, "").Label(t.Tick + " " + x.Who).OnChange(func() {
				next := maps.Clone(m.chosen.Peek())
				if delete(next, x.ID); on.Peek() {
					next[x.ID] = true
				}
				m.chosen.Set(next)
			})
		})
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
			ui.Row().Style(s.Gap(8), s.Margin(6, 0, 0, 0)).Children(func() {
				ui.Show(func() bool { return m.round().Work || m.withoutRex() }, func() {
					label := t.Work
					if x.Working {
						label = t.GoTo
					}
					button(label, icons.SquareTerminal, plain, func() { m.work([]string{x.ID}) }).Label(label + " " + x.Who).Disabled(m.locked)
				})
				button(func() string {
					if m.reads(x.ID) {
						return t.Shut
					}
					return t.Look
				}, icons.Mail, plain, func() {
					do := desk.MailOpen
					if ui.Untrack(func() bool { return m.reads(x.ID) }) {
						do = desk.MailShut
					}
					m.press(do, x.ID, x.Who)()
				}).Label(t.Look + " " + x.Who).Disabled(m.locked)
				if x.Gmail {
					button(t.Gmail, icons.ExternalLink, plain, m.press(desk.MailGmail, x.ID, x.Who)).Label(t.Gmail + " " + x.Who).Disabled(m.locked)
				}
				if x.Noted {
					pill(t.Noted, toneGood)
				} else if x.CanNote {
					button(t.Note, icons.Bell, plain, m.press(desk.MailNote, x.ID, x.Who)).Label(t.Note + " " + x.Who).Disabled(m.locked)
				}
			})
			ui.Show(func() bool { return m.reads(x.ID) }, func() {
				ui.Column().Style(s.Margin(6, 0, 0, 0), s.Padding(10, 12), s.Radius(8), s.Background(quiet)).Children(func() {
					ui.Text(func() string {
						if o := m.round().Open; o != nil && o.Text != "" {
							return o.Text
						}
						return t.Empty
					}).Style(normal).Selectable()
				})
			})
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
