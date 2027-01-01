package view

import (
	"cmp"
	"context"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

func chatKey(c desk.Chat) string { return string(c.App) + c.ID }

// ended says what became of the last message of a chat, with last as the last
// one that was read there. It is empty once the chat went on without on-call.
func (m *Model) ended(c desk.Chat) (string, s.Color) {
	t, muted := m.T.Talks, s.Color(s.Palette.TextMuted)
	e, x := c.Ending, m.lastWords.Get()[chatKey(c)].Last
	if e == nil || x != nil && x.At.After(e.At) {
		return "", muted
	}
	with := func(what, why string) string {
		if why == "" {
			return what
		}
		return what + m.T.Agenda.Colon + why
	}
	switch e.Is {
	case desk.EndSent:
		if x != nil && x.Mine {
			return with(t.Did, x.Text), muted
		}
		return t.Did, muted
	case desk.EndLater:
		if e.Why == desk.ReasonCalm {
			return t.Calm, muted
		}
	case desk.EndQuiet:
		return with(t.Not, e.Text), muted
	case desk.EndTrouble:
		return m.failed(e.Why), amber
	case desk.EndYou:
		return with(t.Waits, cmp.Or(e.Text, m.ai(m.T.Reasons[e.Why]))), amber
	}
	return "", muted
}

// failed is why no answer went out. One that may be out is not called missing.
func (m *Model) failed(why desk.Reason) string {
	reason := m.ai(m.T.Reasons[why])
	switch {
	case reason == "":
		return m.T.Talks.Not
	case why == desk.ReasonUnsure || why == desk.ReasonLook:
		return reason
	}
	return m.T.Talks.Not + m.T.Agenda.Colon + reason
}

// traced is how the last message of a chat was dealt with, below its row. What
// was said is read from the chat now, and again when it goes on.
func (m *Model) traced(c desk.Chat, now func() desk.Chat) {
	t := m.T.Talks
	steps, state, wrong := ui.NewSignal(new([]desk.Trace)), ui.NewSignal("reading"), ""
	ctx, stop := context.WithCancel(context.Background())
	ui.OnCleanup(stop)
	ui.Watch(func() desk.Ending {
		if e := now().Ending; e != nil {
			return *e
		}
		return desk.Ending{}
	}, func(_, _ desk.Ending) {
		go func() {
			got, err := m.svc.Steps(ctx, c)
			m.post(func() {
				switch {
				case ctx.Err() != nil:
				case err != nil:
					wrong = m.explained(err)
					state.Set("failed")
				default:
					steps.Set(&got)
					state.Set("")
				}
			})
		}()
	})
	ui.Column().Style(revealDetail, s.Margin(4, 0, 4, 44), s.Padding(10, 12), s.Radius(9), s.Background(quiet), s.Gap(7)).Children(func() {
		ui.Show(func() bool { return state.Get() != "" || len(*steps.Get()) == 0 }, func() {
			ui.Text(func() string {
				return map[string]string{"reading": t.Reading, "failed": wrong, "": t.NoSteps}[state.Get()]
			}).Style(small)
		})
		ui.DynamicOn(steps.Get, func(list *[]desk.Trace) {
			for i, x := range *list {
				m.traceLine(x, i == len(*list)-1)
			}
		})
		ui.Row().Style(s.Gap(8), s.Margin(3, 0, 0, 0)).Children(func() {
			is := func(o desk.EndKind) func() bool {
				return func() bool { e := now().Ending; return e != nil && e.Is == o }
			}
			ui.Show(is(desk.EndQuiet), func() {
				button(t.Needed, nil, plain, m.about(c, desk.NeedsOne)).Label(t.Needed + " " + c.Name).Tooltip(t.NeededSub).Disabled(m.locked)
			})
			ui.Show(is(desk.EndYou), func() { button(t.Answer, nil, plain, m.toWaits).Label(t.Answer + " " + c.Name) })
			button(m.T.OpenChat[c.App], icons.ExternalLink, plain, m.about(c, desk.OpenChat))
		})
	})
}

func (m *Model) traceLine(x desk.Trace, last bool) {
	t := m.T.Talks
	var ink, dot s.Color = s.Palette.TextMuted, s.Palette.TextMuted
	after := func(what, more string) string {
		if more == "" {
			return what
		}
		return what + m.T.Agenda.Colon + more
	}
	text := ""
	switch x.Is {
	case desk.StepSaid:
		ink = s.Palette.Text
		text = cmp.Or(x.Text, m.T.WeCom.Kinds[x.Type], m.T.WeCom.Kinds["other"])
		if x.Mine {
			text = t.You + text
		} else {
			text = after(x.From, text)
		}
	case desk.StepLost:
		text = t.Lost
	case desk.EndWrite:
		text = t.Began
	case desk.EndAgain:
		text = t.Anew
	case desk.EndLater:
		text = t.Kept
		if x.Why == desk.ReasonCalm {
			text = t.Calm
		}
	case desk.EndYours:
		text = t.Yours
	case desk.EndSent:
		text, dot = after(t.Sent, x.Text), green
	case desk.EndQuiet:
		text, dot = after(t.Quiet, x.Text), green
	case desk.EndTrouble:
		text, dot = m.failed(x.Why), amber
	case desk.EndYou:
		text, dot = after(t.Waits, cmp.Or(x.Text, m.ai(m.T.Reasons[x.Why]))), amber
	default:
		return
	}
	if last {
		ink = s.Palette.Text
	}
	ui.Row().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
		at := ""
		if x.Is != desk.StepLost {
			at = m.clock(x.At)
		}
		ui.Text(at).Style(small, digits, s.MinWidth(36), s.NoShrink(true))
		ui.Box().Style(s.Width(7), s.Height(7), s.Radius(4), s.Margin(5, 0, 0, 0), s.Background(dot), s.NoShrink(true))
		ui.Text(text).Style(small, s.MaxLines(3), s.Grow(1), s.Basis(0), s.TextColor(ink))
	})
}
