package view

import (
	"strings"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const wecomIssue = "https://github.com/leeguooooo/shikigami/issues/221"

// clip is replaced in tests.
var clip = func(text string) { mygo.Clipboard.WriteText(text) }

// relay is never nil, as mailbox.
func (m *Model) relay() desk.Relay {
	if x := m.snap.Get().WeCom; x != nil {
		return *x
	}
	return desk.Relay{}
}

func (m *Model) wecomName() string { return m.T.WeCom.Name + m.T.Apps.Beta }

// wecomRow stands among the chat apps, where it is turned on.
func (m *Model) wecomRow() {
	t := m.T.WeCom
	ui.Row().Style(row, s.Gap(12)).Children(func() {
		ui.DynamicOn(func() bool { return m.relay().On }, func(on bool) {
			if on {
				glyph(icons.Check, toneGood, 32)
			} else {
				glyph(icons.Plus, toneQuiet, 32)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(m.wecomName()).Style(strong)
			ui.Text(func() string {
				switch x := m.relay(); {
				case !x.On:
					return t.RowOff
				case x.Trouble != "" && t.Troubles[x.Trouble] != "":
					return t.Troubles[x.Trouble]
				case x.Found == "none":
					return t.None
				case len(x.Items) > 0:
					return t.Waits(len(x.Items))
				}
				return t.RowOn
			}).Style(small)
		})
		m.asideButton(byWeCom, t.Name)
		button(t.See, nil, plain, func() { m.Go(pageWeCom) }).Label(t.See + " " + t.Name)
	})
}

// wecom is what WeCom passed on to WeChat, with drafts. The user sends.
func (m *Model) wecom() {
	t := m.T.WeCom
	at := m.relay
	m.column(m.wecomName(), nil)
	m.sheet(func() {
		ui.Show(func() bool { return m.snap.Get().Fault == desk.Stopped }, func() {
			notice(m.T.Douyin.ServiceOff, func() {
				button(m.T.FaultFix[desk.Stopped], nil, plain, func() { m.Do(desk.Action{Do: desk.Retry}) }).Disabled(m.locked)
			})
		})
		ui.Show(func() bool { return m.snap.Get().Paused }, func() {
			notice(m.T.Douyin.Paused, func() { button(m.T.ResumeAll, nil, plain, m.Toggle).Disabled(m.locked) })
		})
		ui.DynamicOn(func() string {
			x := at()
			if !x.Installed {
				return "no_cli"
			}
			return x.Trouble
		}, func(why string) {
			text := t.Troubles[why]
			if why == "old" && len(ui.Untrack(m.box).Short) > 0 {
				text = "" // said below, with what comes next
			}
			if text == "" {
				return
			}
			notice(text, func() {
				if why == "no_cli" && ui.Untrack(m.snap.Get).Tools != nil {
					button(m.T.Douyin.GetTool, nil, plain, func() { m.showTool("wechat-use") })
				}
			})
		})
		m.short("wechat-use", "wecom")
		ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			ui.Column().Style(card).Children(func() {
				setting(t.Switch, t.SwitchSub, func() {
					m.toggle(t.Switch, func() bool { return at().On }, func(on bool) {
						if on {
							m.press(desk.RelayOn, "", t.Name)()
						} else {
							m.press(desk.RelayOff, "", t.Name)()
						}
					})
				})
			})
			ui.Text(t.Note).Style(small, s.Padding(0, 4))
		})
		ui.Show(func() bool { x := at(); return x.On && x.Found == "none" }, m.wecomSteps)
		ui.Show(func() bool { return at().Found == "reminder" }, func() { notice(t.Reminder, func() {}) })
		ui.Show(func() bool { x := at(); return x.On && x.Found != "none" }, func() {
			m.wecomItems()
			ui.Show(func() bool { return len(at().Groups) > 0 }, m.wecomGroups)
		})
		ui.Show(func() bool { return at().On }, func() {
			ui.Row().Style(s.Gap(8), s.Padding(0, 4), s.NoShrink(true)).Children(func() {
				ui.Text(func() string {
					if x := at(); !x.Looked.IsZero() {
						return t.Seen(m.ago(x.Looked)())
					}
					return t.Never
				}).Style(small, s.Grow(1), s.MinWidth(0))
				button(t.Look, icons.RefreshCw, plain, m.press(desk.RelayLook, "", t.Name)).Disabled(m.locked)
			})
		})
	})
}

// wecomSteps is what to switch on while nothing was ever passed on.
func (m *Model) wecomSteps() {
	t := m.T.WeCom
	ui.Column().Style(card, s.Padding(16), s.Gap(8), s.NoShrink(true)).Children(func() {
		ui.Text(t.None).Style(strong)
		ui.Text(t.NoneSub).Style(normal)
		for _, step := range t.Steps {
			ui.Row().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				ui.Text("•").Style(normal)
				ui.Text(step).Style(normal, s.Grow(1), s.MinWidth(0))
			})
		}
		ui.Row().Style(s.Gap(12), s.Align(s.Center), s.Margin(4, 0, 0, 0)).Children(func() {
			ui.Text(t.Still).Style(small, s.Grow(1), s.MinWidth(0))
			button(t.Tell, icons.ExternalLink, plain, func() { _ = mygo.Shell.OpenExternal(wecomIssue) })
		})
	})
}

func (m *Model) wecomItems() {
	t := m.T.WeCom
	of := func() []desk.RelayItem { return m.relay().Items }
	// A chat with something new is another one: what the user typed was for the last.
	key := func(w desk.RelayItem) string { return w.ID + w.At.String() }
	section(t.Waiting, func() {
		ui.For(of, key, func(w desk.RelayItem) {
			between(func() bool { l := of(); return len(l) == 0 || key(l[0]) == key(w) })
			m.wecomItem(w)
		})
		ui.Show(func() bool { return len(of()) == 0 }, func() {
			ui.Row().Style(row).Children(func() { ui.Text(t.Nothing).Style(small, s.Grow(1), s.MinWidth(0)) })
		})
	})
}

func (m *Model) wecomItem(w desk.RelayItem) {
	t := m.T.WeCom
	now := func() desk.RelayItem {
		return find(m.relay().Items, func(x desk.RelayItem) bool { return x.ID == w.ID })
	}
	draft := ui.NewSignal(w.Draft)
	ui.Watch(func() string { return now().Draft }, func(is, was string) {
		if v := strings.TrimSpace(draft.Peek()); v == "" || v == was {
			draft.Set(is)
		}
	})
	ui.Row().Style(row, s.Align(s.Start)).Children(func() {
		face(w.Name, w.Group, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
			ui.Row().Style(s.Gap(6)).Children(func() {
				ui.Text(w.Name).Style(strong, oneLine)
				ui.Text(m.ago(w.At)).Style(small, s.NoWrap(true), s.NoShrink(true))
			})
			if w.More {
				ui.Text(t.More).Style(small)
			}
			for _, l := range w.Lines {
				text := l.Text
				if l.Kind != "" {
					if text = t.Kinds[l.Kind]; text == "" {
						text = t.Kinds["other"]
					}
					if l.Kind == "link" && l.Text != "" {
						text += " " + l.Text
					}
				}
				if l.From != "" && (w.Group || l.From != w.Name) {
					text = l.From + ": " + text
				}
				ui.Text(text).Style(normal).Selectable()
			}
			ui.Show(func() bool { x := now(); return x.Copied || x.Drafting || x.Why != "" }, func() {
				ui.Text(func() string {
					x := now()
					switch {
					case x.Copied:
						return t.Copied
					case x.Drafting:
						return t.Drafting
					case t.NoDraft[x.Why] != "":
						return t.NoDraft[x.Why]
					}
					return m.ai(m.T.Douyin.NoDraft[x.Why])
				}).Style(small)
			})
			ui.TextArea(draft).Lines(1, 8).Placeholder(t.Write).Label(t.Write+" "+w.Name).
				Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13), s.Margin(4, 0, 0, 0))
			ui.Row().Style(s.Gap(8), s.Margin(4, 0, 0, 0), s.Wrap(true)).Children(func() {
				button(t.Copy, icons.Copy, primary, func() {
					if !m.here() { // it is pasted into WeCom over there
						return
					}
					x, text := now(), strings.TrimSpace(draft.Peek())
					// The AI's words leave with its mark; what the user typed is theirs.
					if text == strings.TrimSpace(x.Draft) && x.Marked != "" {
						text = x.Marked
					}
					clip(text)
					m.press(desk.RelayTake, w.ID, w.Name)()
				}).Label(t.Copy + " " + w.Name).Disabled(func() bool { return m.locked.Get() || strings.TrimSpace(draft.Get()) == "" })
				button(t.Done, nil, plain, m.press(desk.RelayDone, w.ID, w.Name)).Label(t.Done + " " + w.Name).Disabled(m.locked)
				ui.Show(func() bool { x := now(); return !x.Drafting && x.Why != "unread" && x.Why != "who" }, func() {
					button(t.Again, nil, bare, m.press(desk.RelayAgain, w.ID, w.Name)).Label(t.Again + " " + w.Name).Disabled(m.locked)
				})
			})
		})
	})
}

func (m *Model) wecomGroups() {
	t := m.T.WeCom
	of := func() []desk.RelayGroup { return m.relay().Groups }
	ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
		section(t.Groups, func() {
			ui.For(of, func(g desk.RelayGroup) string { return g.ID }, func(g desk.RelayGroup) {
				between(func() bool { l := of(); return len(l) == 0 || l[0].ID == g.ID })
				ui.Row().Style(row, s.Gap(16)).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
						ui.Text(g.Name).Style(strong, oneLine)
						if g.Unsure {
							ui.Text(t.Unsure).Style(small)
						}
					})
					m.toggle(g.Name, func() bool { return find(of(), func(x desk.RelayGroup) bool { return x.ID == g.ID }).On }, func(on bool) {
						if on {
							m.press(desk.RelayCover, g.ID, g.Name)()
						} else {
							m.press(desk.RelayUncover, g.ID, g.Name)()
						}
					})
				})
			})
		})
		ui.Text(t.GroupsSub).Style(small, s.Padding(0, 4))
	})
}
