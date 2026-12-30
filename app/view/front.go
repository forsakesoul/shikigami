package view

import (
	"fmt"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const frontMax = 2000

// fronted is never nil, as mailbox.
func (m *Model) fronted() desk.Front {
	if x := m.snap.Get().Front; x != nil {
		return *x
	}
	return desk.Front{}
}

// showsFront: a bot is connected, or the user went to the page.
func (m *Model) showsFront() bool {
	x := m.snap.Get().Front
	return x != nil && (x.Connected || m.page.Get() == pageFront)
}

func frontOver(i desk.FrontItem) bool { return i.State == "sent" || i.State == "back" }

// frontRow stands below Telegram among the chat apps: the user's own account
// and the bot are connected one without the other.
func (m *Model) frontRow() {
	t := m.T.Front
	ui.Row().Style(row, s.Gap(12)).Children(func() {
		ui.DynamicOn(func() string {
			switch x := m.fronted(); {
			case !x.Connected:
				return ""
			case x.Trouble != "":
				return "trouble"
			}
			return "on"
		}, func(k string) {
			switch k {
			case "trouble":
				glyph(icons.CircleAlert, toneWait, 32)
			case "on":
				glyph(icons.Check, toneGood, 32)
			default:
				glyph(icons.Plus, toneQuiet, 32)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(m.appName(desk.FrontBot)).Style(strong)
			ui.Text(func() string {
				x := m.fronted()
				n := 0
				for _, i := range x.Items {
					if !frontOver(i) {
						n++
					}
				}
				switch {
				case !x.Connected:
					return t.RowOff
				case t.Troubles[x.Trouble] != "":
					return t.Troubles[x.Trouble]
				case n > 0:
					return t.Waits(n)
				}
				return t.RowOn
			}).Style(small)
		})
		ui.DynamicOn(func() bool { return m.fronted().Connected }, func(on bool) {
			if !on {
				button(t.Connect, nil, primary, func() { m.connect(desk.FrontBot) }).Label(t.Connect + " " + t.Bot).Disabled(m.locked)
				return
			}
			button(m.T.WeCom.See, nil, plain, func() { m.Go(pageFront) }).Label(m.T.WeCom.See + " " + t.Name)
			button(m.T.Apps.Manage, nil, plain, func() { m.connect(desk.FrontBot) }).Label(m.T.Apps.Manage + " " + t.Bot).Disabled(m.locked)
		})
	})
}

// front is the page of the front desk.
func (m *Model) front() {
	t := m.T.Front
	at := m.fronted
	column(t.Name+m.T.Apps.Beta, func() {
		ui.Show(func() bool { return at().Connected }, func() {
			button(m.T.Apps.Manage, nil, plain, func() { m.connect(desk.FrontBot) }).Label(m.T.Apps.Manage + " " + t.Bot).Disabled(m.locked)
		})
	})
	sheet(func() {
		ui.Show(func() bool { return m.snap.Get().Fault == desk.Stopped }, func() {
			notice(m.T.Douyin.ServiceOff, func() {
				button(m.T.FaultFix[desk.Stopped], nil, plain, func() { m.Do(desk.Action{Do: desk.Retry}) }).Disabled(m.locked)
			})
		})
		ui.Show(func() bool { return m.snap.Get().Paused }, func() {
			notice(m.T.Douyin.Paused, func() { button(m.T.ResumeAll, nil, plain, m.Toggle).Disabled(m.locked) })
		})
		ui.DynamicOn(func() string { return at().Trouble }, func(why string) {
			if text := t.Troubles[why]; text != "" {
				notice(text, func() {})
			}
		})
		ui.Show(func() bool { return at().Missed }, func() { notice(t.Missed, func() {}) })
		ui.Column().Style(s.Gap(2), s.Padding(0, 4), s.NoShrink(true)).Children(func() {
			ui.Text(t.Note).Style(normal)
			ui.Text(t.NoteSub).Style(small)
		})
		ui.Show(func() bool { return !at().Connected }, func() {
			ui.Row().Style(s.Padding(0, 4), s.NoShrink(true)).Children(func() {
				button(t.Connect, nil, primary, func() { m.connect(desk.FrontBot) }).Label(t.Connect + " " + t.Bot).Disabled(m.locked)
			})
		})
		ui.Show(func() bool { return at().Connected }, func() {
			m.frontItems()
			ui.Show(func() bool { return len(at().Cases) > 0 }, m.frontCases)
			m.frontGroups()
			m.frontMaterial()
			ui.Column().Style(card, s.NoShrink(true)).Children(func() {
				setting(t.Level, t.LevelSub, func() {
					m.pick(t.Level, []string{"me", "common", "all"}, 190, func() string { return at().Level }, func(x string) string { return t.Levels[x] }, func(x string) {
						m.Do(desk.Action{Do: desk.FrontLevel, Text: x})
					})
				})
				line()
				ui.Show(func() bool { return at().Repo != "" }, func() {
					setting(t.Direct, t.DirectSub, func() {
						m.toggle(t.Direct, func() bool { return at().Direct }, func(on bool) {
							m.Do(desk.Action{Do: desk.FrontDirect, Name: t.Direct, Text: map[bool]string{true: "on"}[on]})
						})
					})
					line()
					// The list is made anew when sessions come and go.
					ui.DynamicOn(func() string { x := at(); return fmt.Sprint(x.Sessions, x.Fixer) }, func(string) {
						x, of, names := ui.Untrack(at), []string{""}, map[string]string{"": t.NoFixer}
						for _, w := range x.Sessions {
							of, names[w.ID] = append(of, w.ID), w.Name
						}
						if !slices.Contains(of, x.Fixer) {
							of, names[x.Fixer] = append(of, x.Fixer), x.Fixer
						}
						setting(t.Fixer, t.FixerSub, func() {
							m.pick(t.Fixer, of, 190, func() string { return at().Fixer }, func(id string) string { return names[id] }, func(id string) {
								m.Do(desk.Action{Do: desk.FrontFixer, Name: names[id], Text: id})
							})
						})
					})
					line()
				})
				setting(t.Pause, t.PauseSub, func() {
					m.toggle(t.Pause, func() bool { return !at().Paused }, func(on bool) {
						if on {
							m.press(desk.FrontResume, "", t.Name)()
						} else {
							m.press(desk.FrontPause, "", t.Name)()
						}
					})
				})
				line()
				setting(t.Cap, func() string { return dotted(t.Used(at().Used, at().Cap), t.CapSub) }, func() {
					of := []string{}
					for _, n := range ui.Untrack(at).Caps {
						of = append(of, strconv.Itoa(n))
					}
					m.pick(t.Cap, of, 100, func() string { return strconv.Itoa(at().Cap) }, func(x string) string { return x }, func(x string) {
						m.Do(desk.Action{Do: desk.FrontCap, Text: x})
					})
				})
			})
		})
	})
}

// pickFile is replaced in tests.
var pickFile = func(title string) string {
	got, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Message: title, Filters: []mygo.FileFilter{{Name: "Markdown, text", Extensions: []string{"md", "markdown", "txt"}}}})
	if err != nil || len(got) == 0 {
		return ""
	}
	return got[0]
}

// frontMaterial is what the AI answers from.
func (m *Model) frontMaterial() {
	t := m.T.Front
	of := func() []desk.FrontFile { return m.fronted().Files }
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		section(t.Files, func() {
			ui.For(of, func(f desk.FrontFile) string { return f.Path }, func(f desk.FrontFile) {
				name := filepath.Base(f.Path)
				ui.Row().Style(row, s.Gap(16)).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
						ui.Text(name).Style(strong, oneLine)
						ui.Text(func() string {
							if find(of(), func(x desk.FrontFile) bool { return x.Path == f.Path }).Gone {
								return t.Gone
							}
							return tilde(f.Path)
						}).Style(small, oneLine)
					})
					button(t.Remove, nil, plain, func() { m.Do(desk.Action{Do: desk.FrontFileOff, Name: name, Text: f.Path}) }).Label(t.Remove + " " + name).Disabled(m.locked)
				})
				line()
			})
			ui.Row().Style(row, s.Gap(16)).Children(func() {
				ui.Text(t.PickFile).Style(small, s.Grow(1), s.MinWidth(0))
				button(t.AddFile, icons.Plus, plain, func() {
					go func() {
						if path := pickFile(t.PickFile); path != "" {
							m.post(func() { m.Do(desk.Action{Do: desk.FrontFileAdd, Name: filepath.Base(path), Text: path}) })
						}
					}()
				}).Disabled(m.locked)
			})
			line()
			ui.Column().Style(s.Padding(12, 16), s.Gap(6)).Children(func() {
				ui.Text(t.Repo).Style(strong)
				ui.Text(t.RepoSub).Style(small)
				repo := ui.NewSignal(ui.Untrack(m.fronted).Repo)
				ui.Watch(func() string { return m.fronted().Repo }, func(is, was string) {
					if repo.Peek() == was {
						repo.Set(is)
					}
				})
				save := func() { m.Do(desk.Action{Do: desk.FrontRepo, Name: t.Repo, Text: strings.TrimSpace(repo.Peek())}) }
				ui.Row().Style(s.Gap(8)).Children(func() {
					ui.TextInput(repo).Placeholder("owner/name").OnSubmit(save).Label(t.Repo).Disabled(m.locked).Style(s.Grow(1), s.MinWidth(0), s.Height(30), s.FontSize(13))
					button(t.Save, nil, plain, save).Label(t.Save + " " + t.Repo).Disabled(func() bool { return m.locked.Get() || strings.TrimSpace(repo.Get()) == m.fronted().Repo })
				})
			})
		})
		ui.Text(t.FilesSub).Style(small, s.Padding(0, 4))
	})
}

func (m *Model) frontItems() {
	t := m.T.Front
	part := func(over bool) func() []desk.FrontItem {
		return func() []desk.FrontItem {
			return slices.DeleteFunc(slices.Clone(m.fronted().Items), func(i desk.FrontItem) bool { return frontOver(i) != over })
		}
	}
	// With something new it is another one: what the user typed was for the last.
	key := func(i desk.FrontItem) string { return i.ID + i.At.String() }
	list := func(of func() []desk.FrontItem, show func(desk.FrontItem)) {
		ui.For(of, key, func(i desk.FrontItem) {
			between(func() bool { l := of(); return len(l) == 0 || key(l[0]) == key(i) })
			show(i)
		})
	}
	open, over := part(false), part(true)
	section(t.Waiting, func() {
		list(open, m.frontItem)
		ui.Show(func() bool { return len(open()) == 0 }, func() {
			ui.Row().Style(row).Children(func() { ui.Text(t.Nothing).Style(small, s.Grow(1), s.MinWidth(0)) })
		})
	})
	ui.Show(func() bool { return len(over()) > 0 }, func() { section(t.Over, func() { list(over, m.frontSaid) }) })
}

// frontAsked is who asked what, in which group.
func (m *Model) frontAsked(i desk.FrontItem) {
	t := m.T.Front
	ui.Row().Style(s.Gap(6)).Children(func() {
		ui.Text(i.From).Style(strong, oneLine)
		ui.Text(dotted(i.Group, m.ago(i.At)())).Style(small, oneLine)
	})
	if i.More {
		ui.Text(t.More).Style(small)
	}
	for _, l := range i.Lines {
		text := l.Text
		if l.Kind != "" {
			kind := m.T.WeCom.Kinds[l.Kind]
			if kind == "" {
				kind = m.T.WeCom.Kinds["other"]
			}
			text = strings.TrimSpace(kind + " " + text)
		}
		ui.Text(text).Style(normal).Selectable()
	}
}

func (m *Model) frontItem(i desk.FrontItem) {
	t := m.T.Front
	now := func() desk.FrontItem {
		return find(m.fronted().Items, func(x desk.FrontItem) bool { return x.ID == i.ID })
	}
	draft := ui.NewSignal(i.Draft)
	ui.Watch(func() string { return now().Draft }, func(is, was string) {
		if v := strings.TrimSpace(draft.Peek()); v == "" || v == was {
			draft.Set(is)
		}
	})
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		face(i.From, false, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
			m.frontAsked(i)
			ui.Show(func() bool { x := now(); return x.State != "open" || x.Drafting || x.Why != "" }, func() {
				ui.Text(func() string {
					x := now()
					switch {
					case x.State == "sending":
						return t.Sending
					case x.State == "unsure":
						return t.Unsure
					case x.Drafting:
						return t.Drafting
					case t.Why[x.Why] != "":
						return t.Why[x.Why]
					}
					return m.ai(m.T.Douyin.NoDraft[x.Why])
				}).Style(small)
			})
			ui.Show(func() bool { x := now(); return x.State == "open" && len(x.Basis) > 0 }, func() {
				ui.Text(func() string { return t.Basis(dotted(now().Basis...)) }).Style(small)
			})
			is := func(state string) func() bool { return func() bool { return now().State == state } }
			ui.Show(is("open"), func() {
				ui.TextArea(draft).Lines(1, 8).Placeholder(t.Write).Label(t.Write+" "+i.From).
					Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13), s.Margin(4, 0, 0, 0))
			})
			ui.Row().Style(s.Gap(8), s.Margin(4, 0, 0, 0), s.Wrap(true)).Children(func() {
				ui.Show(is("open"), func() {
					button(t.Send, icons.Send, primary, func() {
						m.Do(desk.Action{Do: desk.FrontSend, ID: i.ID, Name: i.From, Text: strings.TrimSpace(draft.Peek())})
					}).Label(t.Send + " " + i.From).Disabled(func() bool {
						v := strings.TrimSpace(draft.Get())
						return m.locked.Get() || v == "" || utf8.RuneCountInString(v) > frontMax
					})
				})
				ui.Show(func() bool { return now().State != "sending" }, func() {
					button(t.Done, nil, plain, m.press(desk.FrontDone, i.ID, i.From)).Label(t.Done + " " + i.From).Disabled(m.locked)
				})
				ui.Show(func() bool { x := now(); return x.State == "open" && !x.Drafting && !x.Fix }, func() {
					button(t.Again, nil, bare, m.press(desk.FrontAgain, i.ID, i.From)).Label(t.Again + " " + i.From).Disabled(m.locked)
				})
			})
		})
	})
}

// frontSaid is one that is over, with what went out.
func (m *Model) frontSaid(i desk.FrontItem) {
	t := m.T.Front
	now := func() desk.FrontItem {
		return find(m.fronted().Items, func(x desk.FrontItem) bool { return x.ID == i.ID })
	}
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		face(i.From, false, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
			m.frontAsked(i)
			ui.Text(func() string { return now().Said }).Style(normal, s.Padding(0, 0, 0, 12)).Selectable()
			ui.Text(func() string {
				if now().State == "back" {
					return t.TakenBack
				}
				if now().Auto {
					return dotted(t.Sent, t.Auto, m.ago(now().SaidAt)())
				}
				return dotted(t.Sent, m.ago(now().SaidAt)())
			}).Style(small)
		})
		ui.Show(func() bool { return now().Back }, func() {
			button(t.Back, nil, plain, m.press(desk.FrontBack, i.ID, i.From)).Label(t.Back + " " + i.From).Disabled(m.locked)
		})
	})
}

// frontCases are the problems to report, and how far the reported ones are.
func (m *Model) frontCases() {
	t := m.T.Front
	of := func() []desk.FrontCase { return m.fronted().Cases }
	key := func(c desk.FrontCase) string { return c.ID + c.At.String() + fmt.Sprint(c.State == "draft") }
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		section(t.Cases, func() {
			ui.For(of, key, func(c desk.FrontCase) {
				between(func() bool { l := of(); return len(l) == 0 || key(l[0]) == key(c) })
				if c.State == "draft" {
					m.frontProblem(c)
				} else {
					m.frontReported(c)
				}
			})
		})
		ui.Text(t.CasesSub).Style(small, s.Padding(0, 4))
	})
}

func (m *Model) frontProblem(c desk.FrontCase) {
	t := m.T.Front
	now := func() desk.FrontCase {
		return find(m.fronted().Cases, func(x desk.FrontCase) bool { return x.ID == c.ID })
	}
	draft := ui.NewSignal(c.Title + "\n" + c.Text)
	ui.Column().Style(s.Padding(12, 16), s.Gap(6)).Children(func() {
		ui.Text(dotted(c.From, m.ago(c.At)())).Style(small, oneLine)
		if c.Same != "" {
			ui.Text(t.Known(c.Same)).Style(small)
		}
		if !c.Looked {
			ui.Text(t.NotLooked).Style(small)
		}
		ui.Show(func() bool { return now().Failed }, func() { ui.Text(t.NotOpened).Style(small, s.TextColor(red)) })
		ui.TextArea(draft).Lines(2, 12).Label(t.Cases+" "+c.Title).Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13))
		ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
			ui.DynamicOn(func() bool { return m.fronted().SignedIn }, func(in bool) {
				if !in {
					button(t.OnWeb, icons.ExternalLink, plain, func() {
						if strings.HasPrefix(c.Web, "https://github.com/") {
							openPage(c.Web)
						}
					}).Label(t.OnWeb + " " + c.Title)
					return
				}
				label := t.Open
				if c.Same != "" {
					label = t.Add(c.Number)
				}
				button(label, nil, primary, func() {
					m.Do(desk.Action{Do: desk.FrontIssue, ID: c.ID, Name: c.Title, Text: strings.TrimSpace(draft.Peek())})
				}).Label(label + " " + c.Title).Disabled(func() bool {
					title, text, _ := strings.Cut(strings.TrimSpace(draft.Get()), "\n")
					return m.locked.Get() || title == "" || strings.TrimSpace(text) == ""
				})
			})
			button(t.Skip, nil, plain, m.press(desk.FrontNoIssue, c.ID, c.Title)).Label(t.Skip + " " + c.Title).Disabled(m.locked)
		})
		ui.Show(func() bool { return !m.fronted().SignedIn }, func() { ui.Text(t.OnWebSub).Style(small) })
	})
}

func (m *Model) frontReported(c desk.FrontCase) {
	t := m.T.Front
	now := func() desk.FrontCase {
		return find(m.fronted().Cases, func(x desk.FrontCase) bool { return x.ID == c.ID })
	}
	ui.Row().Style(row, s.Gap(16)).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(func() string { return now().Title }).Style(strong, oneLine)
			ui.Text(func() string {
				x := now()
				said := t.Case[x.State]
				if x.State == "fixed" {
					said = t.Fixed(x.Tag)
				}
				if x.State == "open" && x.Asked {
					return dotted(x.From, said, t.Told)
				}
				return dotted(x.From, said)
			}).Style(small)
		})
		ui.Show(func() bool { return strings.HasPrefix(now().URL, "https://github.com/") }, func() {
			button(t.See, icons.ExternalLink, plain, func() { openPage(now().URL) }).Label(t.See + " " + c.Title)
		})
	})
}

func (m *Model) frontGroups() {
	t := m.T.Front
	of := func() []desk.FrontGroup { return m.fronted().Groups }
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		section(t.Groups, func() {
			ui.For(of, func(g desk.FrontGroup) string { return g.ID }, func(g desk.FrontGroup) {
				between(func() bool { l := of(); return len(l) == 0 || l[0].ID == g.ID })
				now := func() desk.FrontGroup { return find(of(), func(x desk.FrontGroup) bool { return x.ID == g.ID }) }
				ui.Row().Style(row, s.Gap(16)).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
						ui.Text(func() string { return now().Name }).Style(strong, oneLine)
						ui.Show(func() bool { return !now().All }, func() { ui.Text(t.OnlyAsked).Style(small) })
					})
					m.toggle(g.Name, func() bool { return now().On }, func(on bool) {
						if on {
							m.press(desk.FrontCover, g.ID, g.Name)()
						} else {
							m.press(desk.FrontUncover, g.ID, g.Name)()
						}
					})
				})
			})
			ui.Show(func() bool { return len(of()) == 0 }, func() {
				ui.Row().Style(row).Children(func() { ui.Text(t.NoGroups).Style(small, s.Grow(1), s.MinWidth(0)) })
			})
		})
		ui.Text(t.GroupsSub).Style(small, s.Padding(0, 4))
	})
}
