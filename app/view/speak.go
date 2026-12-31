package view

import (
	"strings"
	"unicode/utf16"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// ownVoice is how the user writes in a chat alone, empty where that is as
// everywhere.
func ownVoice(c desk.Chat) string {
	if c.Voice == nil {
		return ""
	}
	return c.Voice.Text
}

// speakRow leads from the panel of a chat to how the user writes there.
func (m *Model) speakRow(now func() desk.Chat, open func()) {
	t := m.T.Tune.Speak
	ui.Button("").Label(t.Item).Style(card, s.Align(s.Center), s.Gap(8), s.Padding(11, 14), s.Height(s.Auto), s.Width(s.Fill)).OnClick(open).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(3), s.Align(s.Start)).Children(func() {
			ui.Text(t.Item).Style(strong)
			ui.Text(func() string {
				switch c := now(); {
				case c.Marked:
					return t.SubMarked
				case ownVoice(c) != "":
					return t.SubOwn
				}
				return t.SubUsual
			}).Style(small)
		})
		ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.NoShrink(true), s.TextColor(s.Palette.TextMuted))
	})
}

// speak is what an AI gets on how to write in a chat, part by part, and where
// each comes from. Everything is changed here, and nothing by itself.
func (m *Model) speak(c desk.Chat, now func() desk.Chat) {
	t, who := m.T.Tune.Speak, 0
	if c.Scope == desk.Group {
		who = 1
	}
	editing := ui.NewSignal("") // or voice, or wish
	set := func(do desk.Verb, text string) { m.Do(desk.Action{Do: do, ID: c.ID, App: c.App, Text: text}) }
	usual := func() string {
		if u := m.snap.Get().Usual; u != nil {
			return *u
		}
		return ""
	}
	wish := func() string {
		if w := now().Wish; w != nil {
			return *w
		}
		return ""
	}
	// head names a part, with what changes it.
	head := func(name string, edit func()) {
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			ui.Text(name).Style(strong, s.Grow(1), s.MinWidth(0))
			if edit != nil {
				button(t.Edit, nil, bare, edit).Label(t.Edit + " " + name).Disabled(m.locked)
			}
		})
	}
	says := func(text string) {
		ui.Column().Style(card, s.Padding(10, 14)).Children(func() { ui.Text(text).Style(s.FontSize(13)) })
	}
	write := func(name, hint, from string, fits func(string) bool, do desk.Verb) {
		draft := ui.NewSignal(from)
		ui.Text(name).Style(strong)
		ui.TextArea(draft).Lines(3, 10).Placeholder(hint).Label(name).Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13))
		ui.Text(func() string {
			if !fits(draft.Get()) {
				return t.Long
			}
			return hint
		}).Style(small)
		ui.Row().Style(s.Gap(8), s.Justify(s.End)).Children(func() {
			button(t.Cancel, nil, plain, func() { editing.Set("") })
			button(t.Save, nil, primary, func() {
				set(do, strings.TrimSpace(draft.Peek()))
				editing.Set("")
			}).Disabled(func() bool { return m.locked.Get() || !fits(draft.Get()) })
		})
	}
	type seen struct {
		editing, own, before, usual, wish string
		marked, wishes                    bool
	}
	ui.DynamicOn(func() seen {
		x := now()
		at := seen{editing: editing.Get(), marked: x.Marked, wishes: x.Wish != nil}
		if at.editing != "" { // what is being written stays, whatever comes in
			return at
		}
		at.own, at.usual, at.wish = ownVoice(x), usual(), wish()
		if x.Voice != nil {
			at.before = x.Voice.Before
		}
		return at
	}, func(x seen) {
		ui.Column().Style(s.Gap(16)).Children(func() {
			part := func(fn func()) { ui.Column().Style(s.Gap(6)).Children(fn) }
			switch x.editing {
			case "voice":
				from := ownVoice(ui.Untrack(now))
				if from == "" {
					from = ui.Untrack(usual)
				}
				part(func() {
					write(t.This[who], t.Hint, from, func(v string) bool { return len(strings.TrimSpace(v)) <= desk.VoiceMost }, desk.SetVoice)
				})
				return
			case "wish":
				part(func() {
					write(t.Wants[who], t.WantsHint, ui.Untrack(wish), func(v string) bool { return len(utf16.Encode([]rune(v))) <= desk.WishMost }, desk.SetWish)
				})
				return
			}
			if x.marked {
				ui.Text(t.Marked).Style(small)
			} else {
				ui.Text(t.Gets).Style(small)
				part(func() {
					switch {
					case x.own != "":
						head(t.This[who], func() { editing.Set("voice") })
						says(x.own)
					case x.usual != "":
						edit := func() { set(desk.OpenUsual, "") }
						if m.afar() { // it is a file on the Mac
							edit = nil
						}
						head(t.Usual, edit)
						says(x.usual)
					default:
						head(t.Usual, nil)
						ui.Text(t.NoUsual).Style(small)
					}
				})
			}
			if x.wishes {
				part(func() {
					head(t.Wants[who], func() { editing.Set("wish") })
					if x.wish == "" {
						ui.Text(t.None).Style(small)
					} else {
						says(x.wish)
					}
				})
			}
			if x.marked {
				return
			}
			ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
				if x.own == "" {
					button(t.Write, nil, plain, func() { editing.Set("voice") }).Disabled(m.locked)
				}
				if x.before != "" {
					button(t.Before, nil, plain, func() { set(desk.SetVoice, x.before) }).Disabled(m.locked)
				}
				if x.own != "" {
					button(t.Back, nil, bare, func() { set(desk.SetVoice, "") }).Disabled(m.locked)
				}
			})
		})
	})
}
