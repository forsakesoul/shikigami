package view

import (
	"context"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// drafting is a new entry on its way: the user writes a sentence, sees what was
// understood, and only then has it kept.
type drafting struct {
	text   *ui.Signal[string]
	remind *ui.Signal[bool]
	got    *ui.Signal[*desk.Draft]
	at     time.Time // what the user clicked on; zero for the button
	turn   int
}

func newDrafting(at time.Time) *drafting {
	return &drafting{text: ui.NewSignal(""), remind: ui.NewSignal(false), got: ui.NewSignal(&desk.Draft{}), at: at}
}

// readDraft has the sentence read again.
func (m *Model) readDraft(d *drafting) {
	d.turn++
	turn, text := d.turn, strings.TrimSpace(d.text.Peek())
	if text == "" {
		d.got.Set(&desk.Draft{})
		return
	}
	go func() {
		got, err := m.svc.Draft(context.Background(), text, d.at)
		if err != nil {
			got = desk.Draft{Doubt: "failed"}
		}
		m.post(func() {
			if d.turn != turn {
				return
			}
			if got.Remind {
				d.remind.Set(true)
			}
			d.got.Set(&got)
		})
	}()
}

// draftPanel is where it is written.
func (m *Model) draftPanel(d *drafting, shut func()) {
	t := m.T.Draft
	hint := t.Hint
	if !d.at.IsZero() {
		hint = t.Here
		ui.Text(m.when(desk.When{At: d.at})).Style(small, digits)
	}
	save := func() {
		if x := d.got.Peek(); x.Title != "" && x.Doubt == "" {
			m.keepDraft(*x, d.remind.Peek())
			shut()
		}
	}
	ui.TextInput(d.text).OnSubmit(save).Placeholder(hint).Label(t.New).Disabled(m.locked).Style(s.Width(s.Fill), s.Height(34), s.FontSize(13)).Focus()
	ui.Watch(d.text.Get, func(string, string) { m.readDraft(d) })
	ui.DynamicOn(d.got.Get, func(x *desk.Draft) {
		if x.Title == "" && x.Doubt == "" {
			return
		}
		m.understood(*x, d.remind, func(at time.Time) { d.got.Set(settled(*x, at)) })
	})
	ui.Row().Style(s.Gap(8), s.Margin(4, 0, 0, 0)).Children(func() {
		button(t.Save, nil, primary, save).Disabled(func() bool { x := d.got.Get(); return m.locked.Get() || x.Title == "" || x.Doubt != "" })
		button(m.T.Cancel, nil, plain, shut)
	})
}

// settled is a draft whose time the user picked.
func settled(x desk.Draft, at time.Time) *desk.Draft {
	x.At, x.Doubt, x.Either = at, "", nil
	return &x
}

// understood shows what a sentence was taken for. What is not certain is said,
// and never passed off as settled.
func (m *Model) understood(x desk.Draft, remind *ui.Signal[bool], pick func(time.Time)) {
	t := m.T.Draft
	ui.Column().Style(s.Padding(10, 12), s.Gap(6), s.Radius(8), s.Background(quiet)).Children(func() {
		if x.Title != "" {
			ui.Text(x.Title).Style(strong)
		}
		if at := m.when(x.When); at != "" && x.Doubt == "" {
			ui.Text(at).Style(s.FontSize(15), s.FontWeight(s.Semibold), s.LineHeight(1.4), s.TextColor(accent), digits)
		}
		if x.Doubt != "" {
			why := t.Doubts[x.Doubt]
			if why == "" {
				why = t.Doubts["failed"]
			}
			known(icons.CircleAlert, why, amber)
			if len(x.Either) > 0 {
				ui.Row().Style(s.Gap(8)).Children(func() {
					for _, at := range x.Either {
						button(m.when(desk.When{At: at}), nil, plain, func() { pick(at) })
					}
				})
			}
			return
		}
		if !x.At.IsZero() {
			ui.Checkbox(remind, t.Remind)
		}
		ui.Text(t.Into[m.goesInto(x.When)]).Style(small)
	})
}

// goesInto is where such an entry is written.
func (m *Model) goesInto(w desk.When) string {
	switch {
	case w.At.IsZero():
		return "list"
	case m.dates().Place == "far":
		return "far"
	}
	return "mac"
}

func (m *Model) keepDraft(x desk.Draft, remind bool) {
	m.Do(desk.Action{Do: desk.DateNew, Name: x.Title, Text: x.Kept(remind)})
}

// newDate is the button for one, at the top of the page.
func (m *Model) newDate() {
	open := ui.NewSignal(false)
	b := button(m.T.Draft.New, icons.Plus, bare, func() { open.Set(!open.Peek()) }).Disabled(m.locked)
	ui.Popover(b, open, func(panel ui.Element) {
		panel.Style(s.Width(380), s.Padding(14, 16), s.Gap(8), s.Radius(12))
		m.draftPanel(newDrafting(time.Time{}), func() { open.Set(false) })
	})
}

// newHere lets a click on a free time of a day begin one, at the half hour.
func (m *Model) newHere(col ui.Element, day time.Time, low, high float32) (show func()) {
	at, y := ui.NewSignal(float32(-1)), float32(0)
	col.OnPointerMove(func(_, to float32) { y = to })
	col.OnClick(func() {
		if hour := float32(int((low+y/hourHigh)*2)) / 2; !m.locked.Peek() && hour < min(high, 24) {
			at.Set(hour)
		}
	})
	return func() {
		ui.DynamicOn(at.Get, func(hour float32) {
			if hour < 0 {
				return
			}
			open := ui.NewSignal(true)
			ui.Watch(open.Get, func(on, _ bool) {
				if !on {
					at.Set(-1)
				}
			})
			slot := ui.Box().Style(s.Position(s.Absolute), s.Left(3), s.Right(4), s.Top((hour-low)*hourHigh+1), s.Height(hourHigh-2), s.Radius(6), s.Background(accentTint), s.BorderWidth(1), s.BorderColor(accent))
			ui.Popover(slot, open, func(panel ui.Element) {
				panel.Style(s.Width(350), s.Padding(14, 16), s.Gap(8), s.Radius(12))
				m.draftPanel(newDrafting(time.Date(day.Year(), day.Month(), day.Day(), int(hour), int(hour*60)%60, 0, 0, time.Local)), func() { open.Set(false) })
			}, ui.Placement{Side: ui.SideRight, Offset: 6})
		})
	}
}

// dateCard is the same in the conversation with the assistant.
func (m *Model) dateCard(x desk.Draft, state string, shut func() bool, press func(desk.Verb, string)) {
	t := m.T.Assist
	boxed(func() {
		ui.Column().Style(s.Padding(12, 14), s.Gap(10)).Children(func() {
			if state != "open" {
				ui.Text(x.Title).Style(strong)
				ui.Text(dotted(m.when(x.When), map[string]string{"yes": m.T.Draft.Saved, "no": t.NotDone, "late": t.Late}[state])).Style(small, digits)
				return
			}
			now, remind := ui.NewSignal(&x), ui.NewSignal(x.Remind)
			ui.DynamicOn(now.Get, func(x *desk.Draft) {
				m.understood(*x, remind, func(at time.Time) { now.Set(settled(*x, at)) })
			})
			ui.Row().Style(s.Gap(8)).Children(func() {
				button(m.T.Draft.Save, nil, primary, func() { press(desk.SayYes, now.Peek().Kept(remind.Peek())) }).Disabled(func() bool { return shut() || now.Get().Doubt != "" })
				button(m.T.Cancel, nil, plain, func() { press(desk.SayNo, "") }).Disabled(shut)
			})
		})
	})
}
