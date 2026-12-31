package view

import (
	"context"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// starting is how far the set-up from the welcome page is.
type starting struct {
	busy   bool
	failed string // what the installer said
}

// begin installs what is missing and sets on-call up.
func (m *Model) begin() {
	if m.starting.Peek().busy {
		return
	}
	m.starting.Set(starting{busy: true})
	go func() {
		_, err := m.svc.Do(context.Background(), desk.Action{Do: desk.Begin})
		m.post(func() {
			m.starting.Set(starting{})
			if err != nil {
				m.starting.Set(starting{failed: err.Error()})
				return
			}
			m.page.Set(pageHome)
			m.load()
		})
	}()
}

// welcome is the whole page while on-call was never set up on this Mac.
func (m *Model) welcome(why desk.Fault) {
	t := m.T.First
	framed(func() {
		m.tongues()
		ui.Column().Style(s.Align(s.Center), s.Gap(6), s.Margin(0, 0, 6, 0)).Children(func() {
			ui.Image(icons.Fox).Style(s.Width(88), s.Height(88))
			ui.Text(t.Title).Style(display, s.Margin(8, 0, 0, 0), s.TextAlign(s.Center))
			ui.Text(t.Sub).Style(normal, s.TextColor(s.Palette.TextMuted), s.TextAlign(s.Center))
		})
		ui.Column().Style(card).Children(func() {
			if why == desk.Missing {
				item(icons.Power, toneAccent, t.Service, t.ServiceGet)
				line()
				item(icons.BookOpen, toneAccent, t.Skill, t.SkillSub)
			} else {
				item(icons.Power, toneAccent, t.Service, t.ServiceHere)
			}
			line()
			item(icons.ShieldCheck, toneAccent, t.Quiet, t.QuietSub)
		})
		ui.Show(func() bool { return m.starting.Get().failed != "" }, func() {
			hint(icons.CircleAlert, toneBad, dotted(t.Failed, t.FailedSub))
			ui.Row().Children(func() {
				button(t.Details, icons.Copy, bare, func() { mygo.Clipboard.WriteText(m.starting.Peek().failed); m.say(ui.Toast{Title: m.T.Copied}) })
			})
		})
	}, func() {
		ui.Text(func() string {
			switch {
			case !m.starting.Get().busy:
				return t.Anytime
			case why == desk.Missing:
				return t.Fetching
			}
			return t.Starting
		}).Style(small, s.Grow(1), s.MinWidth(0))
		ui.Show(func() bool { return m.starting.Get().busy }, func() { ui.Spinner().Style(s.Width(16), s.Height(16)) })
		button(t.Start, nil, primary, m.begin).Disabled(func() bool { return m.starting.Get().busy })
	})
}

// steps are those of the first use, in the service's words.
var steps = []string{"extras", "app", "ai", "chats", "done"}

func (m *Model) step(to string) func() {
	return func() { m.Do(desk.Action{Do: desk.GoToStep, Text: to}) }
}

// firstUse is the step the user is at, in the place of the overview. It is
// kept by the service, so that closing the app loses nothing.
func (m *Model) firstUse(at string) {
	t := m.T.First
	body, foot := m.stepApp, func() {
		if ui.Untrack(m.hasExtras) {
			button(t.Back, nil, bare, m.step("extras"))
		} else {
			button(t.Later, nil, bare, m.step(""))
		}
		ui.Spacer()
		button(t.Next, nil, primary, m.step("ai")).Disabled(func() bool { x := m.snap.Get(); return x.NoApp() && !m.weChatWaits() })
	}
	switch at {
	case "extras":
		on := newTicks()
		m.lookExtras()
		body = func() { m.stepExtras(on) }
		foot = func() {
			button(t.Later, nil, bare, m.step(""))
			ui.Spacer()
			next := func() string {
				if !m.more().Busy && left(on, m.more().Items) != "" {
					return t.Skip
				}
				return t.Next
			}
			button(next, nil, plain, func() {
				// Whoever goes on without Rex is not asked again on the overview.
				if x := ui.Untrack(m.rexItem); x.State == "missing" && !x.Declined {
					m.Do(desk.Action{Do: desk.NoRex})
				}
				m.step("app")()
			}).Disabled(m.locked)
		}
	case "ai":
		pick := m.newPick()
		body = func() { m.stepAI(pick) }
		foot = func() {
			button(t.Back, nil, bare, m.step("app"))
			ui.Spacer()
			button(func() string {
				if pick.Get().id == "" {
					return t.Skip
				}
				return t.Next
			}, nil, primary, func() {
				if pick.Peek().id == "" {
					m.step("chats")()
					return
				}
				m.use(pick.Peek(), m.step("chats"))
			}).Disabled(m.locked)
		}
	case "chats":
		body = m.stepChats
		foot = func() {
			button(t.Back, nil, bare, m.step("ai"))
			ui.Spacer()
			button(t.Finish, nil, primary, m.step("done")).Disabled(m.locked)
		}
	case "done":
		body = m.stepDone
		foot = func() {
			button(t.Back, nil, bare, m.step("chats"))
			ui.Spacer()
			button(t.Open, nil, primary, m.step("")).Disabled(m.locked)
		}
	}
	framed(func() {
		m.path(at)
		body()
	}, foot)
}

// hasExtras tells whether there is a step for what is recommended.
func (m *Model) hasExtras() bool { return len(m.more().Items) > 0 }

// path shows which of the steps are behind.
func (m *Model) path(at string) {
	steps, names, now := steps, m.T.First.Steps[:], 0
	if at != "extras" && !ui.Untrack(m.hasExtras) {
		steps, names = steps[1:], names[1:]
	}
	for i, x := range steps {
		if x == at {
			now = i
		}
	}
	ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Wrap(true)).Children(func() {
		for i, name := range names {
			look, words := toneQuiet, s.Palette.TextMuted
			if i == now {
				look, words = toneAccent, s.Palette.Text
			} else if i < now {
				look = toneGood
			}
			ui.Row().Style(s.Gap(6), s.Align(s.Center)).Children(func() {
				if i < now {
					glyph(icons.Check, look, 20)
				} else {
					ui.Box().Style(s.Width(20), s.Height(20), s.Radius(10), s.Background(look.tint), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						ui.Text(itoa(i+1)).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(look.ink))
					})
				}
				ui.Text(name).Style(small, s.NoWrap(true), s.TextColor(words))
			})
			if i < len(steps)-1 {
				ui.Box().Style(s.Width(22), s.Height(1), s.Background(hairline))
			}
		}
	})
}

func (m *Model) stepApp() {
	t, r := m.T.First, newRisk()
	titled(t.Which, t.WhichSub)
	ui.Column().Style(card).Children(func() { m.appRows(r, false) })
	ui.Show(m.weChatWaits, func() { hint(icons.Info, toneQuiet, t.Meanwhile) })
	m.bringCopy()
}

func (m *Model) stepAI(pick *ui.Signal[picked]) {
	t := m.T.First
	titled(t.AI, t.AISub)
	m.chooser(pick)
	hint(icons.ShieldCheck, toneQuiet, t.AISafe)
}

func (m *Model) stepChats() {
	t := m.T.First
	titled(t.Chats, t.ChatsSub)
	ui.Show(func() bool { x := m.snap.Get(); return x.NoApp() }, func() { hint(icons.Info, toneWait, t.Waits) }, m.firstChats)
}

// firstChats are those there are, and whether replies go out.
func (m *Model) firstChats() {
	t := m.T.First
	ui.Column().Style(card, s.Padding(12, 16), s.Gap(8)).Children(func() {
		ui.Row().Children(func() {
			m.options(t.DraftSub, func() int {
				if m.snap.Get().Trial {
					return 0
				}
				return 1
			}, func(i int) { m.Do(desk.Action{Do: []desk.Verb{desk.StartTry, desk.GoLive}[i]}) }, t.Drafts, t.Live)
		})
		ui.Text(t.DraftSub).Style(small)
	})
	query := ui.NewSignal("")
	ui.SearchField(query).Placeholder(m.T.SearchChats).Label(m.T.SearchChats).Style(s.Height(34))
	m.finder(query, func() int { return 0 }, func(desk.Chat) bool { return true }, func() bool { return true }, true, m.coverRow)
}

func (m *Model) stepDone() {
	t := m.T.First
	connected := func() bool { x := m.snap.Get(); return !x.NoApp() }
	titled(func() string {
		if !connected() {
			return t.NotYet
		}
		if bad := m.noAI(); bad != nil {
			return bad.title
		}
		return t.Done
	}, func() string {
		switch x, bad := m.snap.Get(), m.noAI(); {
		case x.NoApp():
			return t.Waits
		case bad != nil:
			return bad.sub
		case m.covered() == 0 && !x.All && !x.WeChatAll:
			return t.DoneNone
		case x.Trial:
			return t.DoneTrial
		}
		return t.DoneLive
	})
	m.tryOne()
	ui.Column().Style(card).Children(func() {
		item(icons.Hand, toneAccent, t.Speak, t.SpeakSub)
		line()
		item(icons.Moon, toneWait, t.Asleep, t.AsleepSub)
		line()
		item(icons.Power, toneAccent, t.Icon, t.IconSub)
		ui.Show(func() bool { return m.noLark() && connected() }, func() {
			line()
			item(icons.Info, toneWait, t.Here, func() string {
				if m.snap.Get().WeChatReady {
					return t.HereWeChat
				}
				return t.HereSub
			})
		})
	})
	m.folderCard()
}

// framed is a page of the first use: what it is about, and below it where to go.
func framed(body, foot func()) {
	ui.ScrollView().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.MaxWidth(656), s.AlignSelf(s.Center), s.Padding(4, 24, 20, 24), s.Gap(18)).Children(body)
	})
	ui.Row().Style(s.Width(s.Fill), s.MaxWidth(656), s.AlignSelf(s.Center), s.Padding(14, 24, 24, 24), s.Gap(10), s.NoShrink(true), s.Align(s.Center)).Children(foot)
}

func titled[T, V ui.StringValue](title T, sub V) {
	ui.Column().Style(s.Gap(6)).Children(func() {
		ui.Text(title).Style(display)
		ui.Text(sub).Style(normal, s.TextColor(s.Palette.TextMuted))
	})
}

func item[V ui.StringValue](icon *ui.SVG, look tone, title string, sub V) {
	ui.Row().Style(row).Children(func() {
		glyph(icon, look, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(title).Style(strong)
			ui.Text(sub).Style(small)
		})
	})
}

func hint(icon *ui.SVG, look tone, text string) {
	ui.Row().Style(s.Gap(10), s.Padding(10, 14), s.Radius(10), s.Background(look.tint), s.Align(s.Start), s.NoShrink(true)).Children(func() {
		ui.Icon(icon).Style(s.Width(16), s.Height(16), s.Margin(2, 0, 0, 0), s.TextColor(look.ink), s.NoShrink(true))
		ui.Text(text).Style(normal, s.Grow(1), s.MinWidth(0))
	})
}
