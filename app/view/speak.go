package view

import (
	"strings"
	"time"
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
	learn := func(what string) func() { return func() { set(desk.LearnVoice, what) } }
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
		theirs                            bool   // a session wrote the wish
		learning                          string // a stage of it, or empty
		learnt                            int
		hidden                            int
		at                                time.Time
	}
	ui.DynamicOn(func() seen {
		x := now()
		at := seen{editing: editing.Get(), marked: x.Marked, wishes: x.Wish != nil}
		if at.editing != "" { // what is being written stays, whatever comes in
			return at
		}
		at.own, at.usual, at.wish, at.theirs = ownVoice(x), usual(), wish(), x.Origins["wish"].By == "session"
		if x.Voice != nil {
			at.before, at.learnt, at.hidden, at.at = x.Voice.Before, x.Voice.Learnt, x.Voice.Hidden, x.Voice.At
		}
		if x.Learn != nil {
			at.learning = x.Learn.State + x.Learn.On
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
			if x.learning != "" && !x.marked {
				m.learning(c, x.learning, now, learn, func() { learn("stop")(); editing.Set("voice") })
				return
			}
			if x.marked {
				ui.Text(t.Marked).Style(small)
			} else {
				ui.Text(t.Gets).Style(small)
				part(func() {
					switch {
					case x.own != "":
						if x.hidden > 0 { // written anew without them they would be lost
							head(t.This[who], nil)
						} else {
							head(t.This[who], func() { editing.Set("voice") })
						}
						says(x.own)
						if x.hidden > 0 {
							ui.Text(t.Learn.Hidden(x.hidden)).Style(small)
						}
						if x.learnt > 0 {
							ui.Text(t.Learn.From(m.T.Dates.Day(x.at.Local()), x.learnt)).Style(small)
						} else if !x.at.IsZero() { // nobody else can write it
							ui.Text(dotted(m.T.Origin.User, m.T.Dates.Day(x.at.Local()))).Style(small)
						}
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
					name := t.Wants[who]
					if x.theirs { // not in the user's name
						name = m.T.Origin.Theirs[who]
					}
					head(name, func() { editing.Set("wish") })
					if x.wish == "" {
						ui.Text(t.None).Style(small)
					} else {
						says(x.wish)
						m.setBy(c, now, "wish")
					}
				})
			}
			if x.marked {
				return
			}
			ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
				if x.learnt > 0 {
					button(t.Learn.Again, nil, plain, learn("")).Disabled(m.locked)
				} else {
					button(t.Learn.Item, nil, plain, learn("")).Disabled(m.locked)
				}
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
			ui.Text(t.Learn.Asks).Style(small)
		})
	})
}

// learning is what comes of learning from a chat: how far it is, and then the
// same questions answered as now, as it would be, and as the user did.
func (m *Model) learning(c desk.Chat, state string, now func() desk.Chat, learn func(string) func(), write func()) {
	t := m.T.Tune.Speak
	l := t.Learn
	row := func(fn func()) { ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(fn) }
	got := ui.Untrack(now).Learn
	switch state {
	case "writingmac", "readymac", "writingphone", "readyphone":
		says := l.There[got.On]
		ui.Text(says[map[bool]int{false: 0, true: 1}[got.State == "ready"]]).Style(s.FontSize(13))
		row(func() { button(l.Here, nil, plain, learn("")).Disabled(m.locked) })
	case "reading", "writing":
		ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
			ui.Spinner().Style(s.Width(14), s.Height(14), s.NoShrink(true))
			ui.Text(map[string]string{"reading": l.Reading, "writing": l.Writing}[state]).Style(s.FontSize(13), s.MinWidth(0))
		})
		row(func() { button(l.Stop, nil, plain, learn("stop")) })
	case "few":
		ui.Column().Style(card, s.Padding(12, 14), s.Gap(4)).Children(func() {
			ui.Text(l.Few).Style(strong)
			ui.Text(l.FewSub(got.Days, got.N)).Style(small)
		})
		row(func() {
			button(t.Write, nil, plain, write).Disabled(m.locked)
			button(l.OK, nil, bare, learn("stop"))
		})
	case "failed":
		ui.Text(l.Failed).Style(s.FontSize(13))
		row(func() {
			button(l.Retry, nil, plain, learn("")).Disabled(m.locked)
			button(l.OK, nil, bare, learn("stop"))
		})
	case "ready":
		ui.Text(l.Found(got.Days, got.N, got.Usual, got.Turn)).Style(small)
		cell := func(name, text string, tint s.Color) {
			ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Padding(8, 11), s.Gap(3), s.Radius(8), s.Background(tint)).Children(func() {
				ui.Text(name).Style(small)
				ui.Text(text).Style(s.FontSize(13))
			})
		}
		for _, x := range got.Tries {
			ui.Column().Style(s.Gap(6)).Children(func() {
				ui.Text(x.Q).Style(s.FontSize(13), s.FontWeight(s.Medium))
				if onPhone {
					ui.Row().Children(func() { cell(l.Now, x.Now, quiet) })
				}
				ui.Row().Style(s.Gap(8), s.Align(s.Stretch)).Children(func() {
					if !onPhone {
						cell(l.Now, x.Now, quiet)
					}
					cell(l.Then, x.Then, accentTint)
					cell(l.Was, x.Was, quiet)
				})
			})
		}
		ui.DynamicOn(func() string {
			if x := now().Learn; x != nil {
				return strings.Join(x.Examples, "\n")
			}
			return ""
		}, func(all string) {
			if all == "" {
				return
			}
			ui.Column().Style(s.Gap(6)).Children(func() {
				ui.Text(l.Examples).Style(strong)
				ui.Text(l.ExamplesSub).Style(small)
				for _, e := range strings.Split(all, "\n") {
					ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Padding(0, 14, 0, 0)).Children(func() { // the scroll bar is there
						ui.Text(e).Style(s.FontSize(13), s.Grow(1), s.MinWidth(0))
						iconButton(icons.X, l.Drop(e), learn("drop "+e)).Disabled(m.locked)
					})
				}
			})
		})
	}
}

// decide stays in sight below the answers: whether they sound like the user.
func (m *Model) decide(c desk.Chat) {
	l := m.T.Tune.Speak.Learn
	learn := func(what string) func() {
		return func() { m.Do(desk.Action{Do: desk.LearnVoice, ID: c.ID, App: c.App, Text: what}) }
	}
	ui.Row().Style(s.Gap(8), s.Wrap(true), s.NoShrink(true)).Children(func() {
		button(l.Use, nil, primary, learn("use")).Disabled(m.locked)
		button(l.No, nil, plain, learn("again")).Disabled(m.locked)
		button(l.Leave, nil, bare, learn("stop"))
	})
}
