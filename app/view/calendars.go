package view

import (
	"context"
	"fmt"
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// The hours that a day is drawn with.
const dawn, dusk = 8, 20

// slotText is a time with what they show of it.
func (m *Model) slotText(x desk.Slot) string {
	t := m.T.Calendars
	what := x.Title
	if what == "" {
		what = t.Taken
	}
	if x.Whole {
		return dotted(t.Whole, what)
	}
	return x.From.Local().Format("15:04") + "–" + x.To.Local().Format("15:04") + "  " + what
}

// strip is the working day of somebody, dark where it is taken.
func (m *Model) strip(x desk.Calendar) {
	first := midnight(ui.Untrack(m.now.Get), 0)
	minute := func(at time.Time) int { return min(max(int(at.Sub(first).Minutes()), dawn*60), dusk*60) }
	ui.Row().Label(x.Line).Style(s.Height(10), s.Radius(3), s.Overflow(s.Clip), s.Background(quiet), s.NoShrink(true)).Children(func() {
		at := dawn * 60
		piece := func(to int, fn func(ui.Element)) {
			if to > at {
				fn(ui.Box().Style(s.Grow(float32(to-at)), s.Basis(0), s.Height(10)))
				at = to
			}
		}
		// Those of a whole day come after the others, for what they leave.
		for _, y := range x.Slots {
			if y.Whole {
				continue
			}
			piece(minute(y.From), func(ui.Element) {})
			piece(minute(y.To), func(b ui.Element) { b.Tooltip(m.slotText(y)).Style(s.Background(accent)) })
		}
		whole := slices.IndexFunc(x.Slots, func(y desk.Slot) bool { return y.Whole })
		piece(dusk*60, func(b ui.Element) {
			if whole >= 0 {
				b.Tooltip(m.slotText(x.Slots[whole])).Style(s.Background(heat[1]))
			}
		})
	})
}

// hours are the scale of a strip.
func hours() {
	ui.Row().Style(s.Justify(s.SpaceBetween)).Children(func() {
		for h := dawn; h <= dusk; h += 4 {
			ui.Text(fmt.Sprintf("%d:00", h)).Style(small, s.FontSize(10.5), digits)
		}
	})
}

// hasDay tells whether an app they are in has a calendar.
func (w *webbing) hasDay(id string) bool {
	k := ui.Untrack(func() desk.Known { return w.person(id) })
	return k.Left == "" && slices.ContainsFunc(k.Accounts, func(h desk.Handle) bool {
		return h.App == string(desk.Lark) || h.App == string(desk.DingTalk) || h.App == string(desk.Slack)
	})
}

// theirDay is today on the card of somebody.
func (w *webbing) theirDay(id string) {
	day := ui.NewSignalFunc(desk.Calendar{}, nil)
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	go func() {
		got, err := w.svc.Calendars(ctx, []string{id}, false)
		w.post(func() {
			if ctx.Err() == nil && err == nil && len(got.People) == 1 {
				day.Set(got.People[0])
			}
		})
	}()
	ui.DynamicOn(func() string { return fmt.Sprint(day.Get()) }, func(string) {
		x := ui.Untrack(day.Get)
		if x.Line == "" {
			return
		}
		ui.Text(x.Line).Style(normal, s.Margin(10, 0, 0, 0))
		if len(x.Slots) > 0 {
			ui.Column().Style(s.Margin(8, 0, 0, 0), s.Gap(4)).Children(func() {
				w.strip(x)
				hours()
				for _, y := range x.Slots {
					ui.Text(w.slotText(y)).Style(small, digits)
				}
			})
		}
	})
}
