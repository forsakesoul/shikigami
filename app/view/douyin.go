package view

import (
	"math"
	"slices"
	"strings"
	"unicode/utf8"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// replyMax is how long a comment can be on Douyin.
const replyMax = 500

// site is never nil, as mailbox.
func (m *Model) site() desk.Site {
	if x := m.snap.Get().Douyin; x != nil {
		return *x
	}
	return desk.Site{}
}

// showsSite: an account is there or being added, or the user went to the page.
func (m *Model) showsSite() bool {
	x := m.snap.Get().Douyin
	return x != nil && (len(x.Accounts) > 0 || x.Adding != nil || m.page.Get() == pageDouyin)
}

// siteRow stands below the chat apps, where an account is added.
func (m *Model) siteRow() {
	t := m.T.Douyin
	// It cannot be set up on a phone.
	ui.Show(func() bool {
		x := m.snap.Get().Douyin
		return x != nil && !m.afar() && (t.Offer || len(x.Accounts) > 0)
	}, func() {
		line()
		ui.Row().Style(row, s.Gap(12)).Children(func() {
			ui.DynamicOn(func() bool { return len(m.site().Accounts) > 0 }, func(on bool) {
				if on {
					glyph(icons.Check, toneGood, 32)
				} else {
					glyph(icons.Plus, toneQuiet, 32)
				}
			})
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
				ui.Text(t.Name).Style(strong)
				ui.Text(m.siteCovers).Style(small)
			})
			button(t.See, nil, plain, func() { m.Go(pageDouyin) }).Label(t.See + " " + t.Name)
		})
	})
}

// siteCovers is what is looked after there.
func (m *Model) siteCovers() string {
	on, open := 0, 0
	for _, a := range m.site().Accounts {
		open += a.Open
		if a.On && !a.Stopped {
			on++
		}
	}
	return m.T.Douyin.Covers(on, open)
}

// fans tells that there is a circle of them: an account on Douyin, or somebody
// put there by hand.
func (m *Model) fans() bool {
	return len(m.site().Accounts) > 0 || slices.ContainsFunc(m.web().People, func(k desk.Known) bool { return k.In(desk.Fans) })
}

func (m *Model) press(v desk.Verb, id, name string) func() {
	return func() { m.Do(desk.Action{Do: v, ID: id, Name: name}) }
}

// douyin is the accounts on Douyin and the comments that wait for an answer.
func (m *Model) douyin() {
	t := m.T.Douyin
	at := m.site
	picking := func() bool { x := at(); return x.Asked && x.Adding == nil }
	column(t.Name, func() {
		ui.Show(func() bool { x := at(); return x.Installed && len(x.Accounts) > 0 && !x.Asked && x.Adding == nil }, func() {
			button(t.Add, icons.Plus, plain, m.press(desk.BrowserList, "", "")).Disabled(m.locked)
		})
	})
	sheet(func() {
		ui.Show(func() bool { return m.snap.Get().Fault == desk.Stopped }, func() {
			notice(t.ServiceOff, func() {
				button(m.T.FaultFix[desk.Stopped], nil, plain, func() { m.Do(desk.Action{Do: desk.Retry}) }).Disabled(m.locked)
			})
		})
		ui.Show(func() bool { return m.snap.Get().Paused }, func() {
			notice(t.Paused, func() { button(m.T.ResumeAll, nil, plain, m.Toggle).Disabled(m.locked) })
		})
		ui.Show(func() bool { return !at().Installed }, func() {
			notice(t.NoTool, func() {
				if ui.Untrack(m.snap.Get).Tools != nil {
					button(t.GetTool, nil, plain, func() { m.Go(pageTools); m.showTool("chrome-use") })
					return
				}
				button(t.GetTool, icons.ExternalLink, plain, m.press(desk.ToolInstall, "", "")).Disabled(m.locked)
			})
		})
		ui.Show(func() bool { return at().Adding != nil }, m.signingIn)
		ui.Show(picking, m.browsers)
		ui.Show(func() bool { x := at(); return len(x.Accounts) == 0 && !x.Asked && x.Adding == nil }, func() {
			nothing(icons.MessageCircle, t.None, t.NoneSub, func() {
				button(t.Add, icons.Plus, primary, m.press(desk.BrowserList, "", "")).Disabled(func() bool { return m.locked.Get() || !at().Installed })
			})
		})
		ui.Show(func() bool { return len(at().Accounts) > 0 }, func() {
			of := func() []desk.Account { return at().Accounts }
			ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
				section(t.Accounts, func() {
					ui.For(of, func(a desk.Account) string { return a.ID }, func(a desk.Account) {
						between(func() bool { l := of(); return len(l) == 0 || l[0].ID == a.ID })
						m.account(a.ID)
					})
				})
				ui.Text(func() string {
					if n := m.minutes(); n > 0 {
						return t.Wait(n)
					}
					return t.AccountsSub
				}).Style(small, s.Padding(0, 4))
			})
			ui.Show(func() bool { return at().Today != nil }, m.fanfare)
			m.comments()
		})
	})
}

// fanfare is how it is with those who comment. Many people: numbers, and names
// only below, with what they wrote.
func (m *Model) fanfare() {
	t := m.T.Douyin
	now := func() desk.Fanfare {
		if x := m.site().Today; x != nil {
			return *x
		}
		return desk.Fanfare{}
	}
	section(t.Today, func() {
		ui.Column().Style(s.Padding(14, 16), s.Gap(8)).Children(func() {
			ui.Text(func() string {
				x := now()
				if x.Own > 0 {
					return dotted(t.Waiting(x.Waiting), t.Own(x.Own))
				}
				return t.Waiting(x.Waiting)
			}).Style(strong)
			ui.Text(func() string {
				x := now()
				some := func(n int, say func(int) string) string {
					if n == 0 {
						return ""
					}
					return say(n)
				}
				return dotted(t.Fresh(x.Fresh), t.Regular(x.Regular), some(x.Back, t.Back), some(x.Quiet, t.Quiet))
			}).Style(small)
			ui.Show(func() bool { return len(now().Topics) > 0 }, func() {
				ui.Row().Style(s.Gap(6), s.Wrap(true), s.Margin(2, 0, 0, 0)).Children(func() {
					ui.Text(t.Topics).Style(small, s.NoWrap(true))
					ui.For(func() []desk.Topic { return now().Topics }, func(x desk.Topic) desk.Topic { return x }, func(x desk.Topic) { pill(t.Topic(x.Text, x.N), toneQuiet) })
				})
			})
		})
	})
}

// notice is what keeps the page from working, and the button that helps.
func notice(text string, fix func()) {
	ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(amberTint), s.Align(s.Center), s.NoShrink(true)).Children(func() {
		ui.Icon(icons.CircleAlert).Style(s.Width(16), s.Height(16), s.TextColor(amber), s.NoShrink(true))
		ui.Text(text).Style(small, s.TextColor(s.Palette.Text), s.Grow(1), s.MinWidth(0))
		fix()
	})
}

// minutes until Douyin may be looked at again.
func (m *Model) minutes() int {
	free := m.site().Free
	if free.IsZero() {
		return 0
	}
	return max(0, int(math.Ceil(free.Sub(m.now.Get()).Minutes())))
}

// browsers is the choice of a Chrome user for a new account.
func (m *Model) browsers() {
	t := m.T.Douyin
	of := func() []desk.Browser { return m.site().Browsers }
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		section(t.Pick, func() {
			ui.For(of, func(b desk.Browser) string { return b.ID }, func(b desk.Browser) {
				between(func() bool { l := of(); return len(l) == 0 || l[0].ID == b.ID })
				now := func() desk.Browser { return find(of(), func(x desk.Browser) bool { return x.ID == b.ID }) }
				ui.Row().Style(row).Children(func() {
					face(b.Name, false, 32)
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Text(b.Name).Style(strong, oneLine)
						ui.Text(func() string {
							switch x := now(); {
							case x.Used != "":
								return t.Used(x.Used)
							case x.Connected:
								return t.Connected
							case x.Extension:
								return t.NotConnected
							}
							return t.NoExtension
						}).Style(small)
					})
					ui.DynamicOn(now, func(x desk.Browser) {
						switch {
						case x.Used != "":
						case x.Connected:
							button(t.SignIn, nil, primary, m.press(desk.SignInOpen, x.ID, x.Name)).Label(t.SignIn + " " + x.Name).Disabled(m.locked)
						case x.Extension:
							button(t.Connect, nil, plain, m.press(desk.BrowserConnect, x.ID, x.Name)).Label(t.Connect + " " + x.Name).Disabled(m.locked)
						default:
							button(t.GetExtension, nil, plain, m.press(desk.BrowserConnect, x.ID, x.Name)).Label(t.GetExtension + " " + x.Name).Disabled(m.locked)
						}
					})
				})
			})
			ui.Show(func() bool { return len(of()) == 0 }, func() {
				ui.Row().Style(row).Children(func() {
					ui.Text(func() string {
						if m.site().Unlisted {
							return t.NotAllowed
						}
						return t.NoBrowsers
					}).Style(small, s.Grow(1), s.MinWidth(0))
				})
			})
		})
		ui.Row().Style(s.Gap(8), s.Padding(0, 4)).Children(func() {
			ui.Text(t.PickSub).Style(small, s.Grow(1), s.MinWidth(0))
			button(t.Refresh, icons.RefreshCw, plain, m.press(desk.BrowserList, "", "")).Disabled(m.locked)
			button(m.T.Cancel, nil, plain, m.press(desk.SignInCancel, "", "")).Disabled(m.locked)
		})
	})
}

// signingIn waits for the user, who signs in on Douyin's own page.
func (m *Model) signingIn() {
	t := m.T.Douyin
	now := func() desk.SignIn {
		if x := m.site().Adding; x != nil {
			return *x
		}
		return desk.SignIn{}
	}
	ui.Column().Style(card, s.Padding(16), s.Gap(6)).Children(func() {
		ui.Text(func() string { return t.SigningIn(now().Name) }).Style(strong)
		ui.Text(t.SigningInSub).Style(small)
		ui.Show(func() bool { return now().Trouble != "" }, func() {
			ui.Text(func() string { return m.ai(t.Because(now().Trouble)) }).Style(small, s.TextColor(amber))
		})
		ui.Row().Style(s.Gap(8), s.Margin(8, 0, 0, 0)).Children(func() {
			busy := func() bool { return m.locked.Get() || now().Checking }
			button(func() string {
				if now().Checking {
					return t.Checking
				}
				return t.SignedIn
			}, nil, primary, m.press(desk.SignInCheck, "", "")).Disabled(busy)
			ui.Show(func() bool { return now().Trouble == "closed" }, func() {
				button(t.Connect, nil, plain, func() { m.press(desk.BrowserConnect, now().ID, now().Name)() }).Disabled(busy)
			})
			ui.Spacer()
			button(m.T.Cancel, nil, bare, m.press(desk.SignInCancel, "", "")).Disabled(busy)
		})
	})
}

func (m *Model) account(id string) {
	t := m.T.Douyin
	now := func() desk.Account {
		return find(m.site().Accounts, func(a desk.Account) bool { return a.ID == id })
	}
	first := ui.Untrack(now)
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		face(first.Name, false, 36)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(func() string { return now().Name }).Style(strong, oneLine)
			ui.Text(func() string { a := now(); return dotted(t.Number(a.Handle), t.InChrome(a.Chrome)) }).Style(small, oneLine)
			ui.Text(func() string {
				a := now()
				seen := t.Never
				if !a.Read.IsZero() {
					seen = t.Seen(m.ago(a.Read)())
				}
				login := ""
				if !a.Read.IsZero() && a.Trouble == "" {
					login = t.LoginGood
				}
				more := ""
				if a.More {
					more = t.More
				}
				return dotted(login, seen, t.Open(a.Open), more)
			}).Style(small)
			ui.Show(func() bool { return now().Trouble != "" }, func() {
				ui.Text(func() string {
					a := now()
					if a.Stopped {
						return t.Stopped(m.ai(t.Because(a.Trouble)))
					}
					return m.ai(t.Because(a.Trouble))
				}).Style(small, s.TextColor(amber))
			})
			ui.Show(func() bool { a := now(); return a.On && !a.Stopped && !a.Next.IsZero() }, func() {
				ui.Text(func() string { return t.Next(now().Next) }).Style(small)
			})
			ui.Row().Style(s.Gap(8), s.Margin(8, 0, 0, 0)).Children(func() {
				button(func() string {
					if now().Looking {
						return t.Looking
					}
					return t.Look
				}, icons.RefreshCw, plain, m.press(desk.AccountLook, id, first.Name)).Label(t.Look + " " + first.Name).
					Disabled(func() bool { return m.locked.Get() || now().Looking || m.snap.Get().Paused || m.minutes() > 0 })
				ui.Show(func() bool { return now().Trouble == "closed" }, func() {
					button(t.Connect, nil, plain, func() { m.press(desk.BrowserConnect, now().Browser, now().Chrome)() }).Disabled(m.locked)
				})
				button(t.OpenSite, icons.ExternalLink, plain, m.press(desk.AccountOpen, id, first.Name)).Label(t.OpenSite + " " + first.Name).Disabled(m.locked)
				button(t.Remove, nil, bare, m.press(desk.AccountRemove, id, first.Name)).Label(t.Remove + " " + first.Name).Disabled(m.locked)
			})
		})
		ui.Row().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			ui.Text(m.T.Cover).Style(small)
			m.toggle(m.T.Cover+" "+first.Name, func() bool { a := now(); return a.On && !a.Stopped }, func(on bool) {
				if on {
					m.press(desk.AccountOn, id, first.Name)()
				} else {
					m.press(desk.AccountOff, id, first.Name)()
				}
			})
		})
	})
}

func (m *Model) comments() {
	t := m.T.Douyin
	of := func() []desk.Comment { return m.site().Comments }
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		section(t.Comments, func() {
			ui.For(of, func(c desk.Comment) string { return c.ID }, func(c desk.Comment) {
				between(func() bool { l := of(); return len(l) == 0 || l[0].ID == c.ID })
				m.comment(c)
			})
			ui.Show(func() bool { return len(of()) == 0 }, func() {
				ui.Row().Style(row).Children(func() { ui.Text(t.NoComments).Style(small, s.Grow(1), s.MinWidth(0)) })
			})
		})
		ui.Text(t.CommentsSub).Style(small, s.Padding(0, 4))
	})
}

func (m *Model) comment(c desk.Comment) {
	t := m.T.Douyin
	now := func() desk.Comment {
		return find(m.site().Comments, func(x desk.Comment) bool { return x.ID == c.ID })
	}
	draft := ui.NewSignal(c.Draft)
	// A draft that comes later does not replace what the user typed meanwhile.
	ui.Watch(func() string { return now().Draft }, func(is, was string) {
		if v := strings.TrimSpace(draft.Peek()); v == "" || v == was {
			draft.Set(is)
		}
	})
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		m.portrait(ui.Untrack(func() string { return m.fan(c.From) }), c.From, false, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
			ui.Row().Style(s.Gap(6)).Children(func() {
				ui.Text(c.From).Style(strong, oneLine)
				ui.Text(m.ago(c.At)).Style(small, s.NoWrap(true), s.NoShrink(true))
			})
			ui.Show(func() bool { x := now(); return x.Reason != "" || x.Watch != "" }, func() {
				ui.Row().Style(s.Gap(6), s.Wrap(true)).Children(func() {
					ui.DynamicOn(func() string { return now().Watch }, func(w string) {
						if w != "" {
							tone := toneWait
							if w == "distress" {
								tone = toneBad
							}
							pill(t.Watches[w], tone)
						}
					})
					ui.DynamicOn(func() string {
						if x := now(); x.Reason != "" {
							return t.Reason(x.Reason, x.Times)
						}
						return ""
					}, func(why string) {
						if why != "" {
							pill(why, toneAccent)
						}
					})
				})
			})
			text := c.Text
			if text == "" {
				text = t.Picture
			}
			ui.Text(text).Style(normal).Selectable()
			ui.Text(func() string {
				a := find(m.site().Accounts, func(a desk.Account) bool { return a.ID == c.Account })
				who := ""
				if len(m.site().Accounts) > 1 {
					who = a.Name
				}
				return dotted(who, t.On(c.Title))
			}).Style(small, oneLine)
			ui.DynamicOn(func() string { return now().State }, func(state string) {
				visit := func(k look) {
					button(t.Visit, icons.ExternalLink, k, m.press(desk.CommentVisit, c.ID, c.From)).Label(t.Visit + " " + c.From).Disabled(m.locked)
				}
				switch state {
				case desk.CommentOpen:
					ui.Show(func() bool { x := now(); return x.Drafting || x.Why != "" || x.Trouble != "" }, func() {
						ui.Text(func() string {
							x := now()
							switch {
							case x.Trouble != "":
								return t.NotSent(m.ai(t.Because(x.Trouble)))
							case x.Drafting:
								return t.Drafting
							}
							return m.ai(t.NoDraft[x.Why])
						}).Style(small, s.TextColor(func() s.Color {
							if now().Trouble != "" {
								return amber
							}
							return gray
						}))
					})
					ui.TextArea(draft).Lines(1, 6).Placeholder(t.Write).Label(t.Write+" "+c.From).
						Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13), s.Margin(4, 0, 0, 0))
					ui.Row().Style(s.Gap(8), s.Margin(4, 0, 0, 0)).Children(func() {
						over := func() bool { return utf8.RuneCountInString(strings.TrimSpace(draft.Get())) > replyMax }
						button(t.Send, icons.Send, primary, func() {
							m.Do(desk.Action{Do: desk.CommentReply, ID: c.ID, Name: c.From, Text: strings.TrimSpace(draft.Peek())})
						}).Label(t.Send + " " + c.From).Disabled(func() bool {
							busy := find(m.site().Comments, func(x desk.Comment) bool { return x.State == desk.CommentSending })
							return m.locked.Get() || m.snap.Get().Paused || busy.ID != "" || over() || strings.TrimSpace(draft.Get()) == ""
						})
						button(t.Skip, nil, plain, m.press(desk.CommentDismiss, c.ID, c.From)).Label(t.Skip + " " + c.From).Disabled(m.locked)
						visit(bare)
						ui.Show(over, func() { ui.Text(t.TooLong).Style(small, s.TextColor(amber)) })
					})
				case desk.CommentSending:
					ui.Text(func() string { return now().Reply }).Style(normal, s.Padding(8, 12), s.Radius(8), s.Background(quiet))
					ui.Text(t.Sending).Style(small)
				case desk.CommentUnsure:
					ui.Text(func() string { return now().Reply }).Style(normal, s.Padding(8, 12), s.Radius(8), s.Background(quiet)).Selectable()
					ui.Text(t.Unsure).Style(small, s.TextColor(amber))
					ui.Row().Style(s.Gap(8), s.Margin(4, 0, 0, 0)).Children(func() {
						visit(plain)
						button(t.GotIt, nil, plain, m.press(desk.CommentDismiss, c.ID, c.From)).Label(t.GotIt + " " + c.From).Disabled(m.locked)
					})
				case desk.CommentSent:
					ui.Text(func() string { return now().Reply }).Style(normal, s.Padding(8, 12), s.Radius(8), s.Background(quiet))
					ui.Row().Children(func() { pill(t.Sent, toneGood) })
				}
			})
		})
	})
}
