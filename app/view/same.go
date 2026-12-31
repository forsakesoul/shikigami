package view

import (
	"context"
	"errors"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// sharing is the question before a yes to a kind of work.
type sharing struct {
	ask   desk.Ask
	work  *ui.Signal[string]
	days  *ui.Signal[int]
	wrong *ui.Signal[string] // why it was not agreed to, and can be tried again
	busy  *ui.Signal[bool]
}

// canShare: only at the Mac itself.
func (m *Model) canShare(a desk.Ask) bool { return a.Same.Text != "" && !m.afar() }

func (m *Model) shareThis(a desk.Ask) {
	m.sharing.Set(&sharing{a, ui.NewSignal(a.Same.Text), ui.NewSignal(0), ui.NewSignal(""), ui.NewSignal(false)})
}

// shareUntil is the end of today, or of the third or seventh day.
func shareUntil(now time.Time, choice int) time.Time {
	y, mo, d := now.Date()
	return time.Date(y, mo, d+[]int{1, 3, 7}[choice], 0, 0, 0, 0, now.Location())
}

func (m *Model) shareDialog() {
	ui.DialogFor(m.sharing, func(x *sharing, panel ui.Element) {
		t := m.T.Same
		panel.Label(t.Title).Style(s.Width(480), s.Padding(24), s.Radius(14))
		shut := func() { m.sharing.Set(nil) }
		written := func() string { return strings.TrimSpace(x.work.Get()) }
		ui.Column().Style(s.Gap(12)).Children(func() {
			ui.Text(t.Title).Style(heading)
			ui.Text(t.Sub).Style(normal, s.TextColor(s.Palette.TextMuted))
			ui.Column().Style(s.Gap(4)).Children(func() {
				ui.Text(t.Project).Style(small)
				ui.Text(x.ask.Same.Project).Style(strong)
			})
			ui.Column().Style(s.Gap(4)).Children(func() {
				ui.Text(t.Work).Style(small)
				ui.TextArea(x.work).Lines(2, 6).Label(t.Work).Style(s.Width(s.Fill), s.MinHeight(0), s.FontSize(13))
			})
			ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
				ui.Segmented(x.days, t.Days[:]...).Label(t.Title)
				ui.Text(func() string { return m.T.Allowed.Until(m.dayTime(shareUntil(time.Now(), x.days.Get()))) }).Style(small)
			})
			ui.Column().Style(s.Gap(4)).Children(func() {
				ui.Text(t.Now).Style(small)
				ui.ScrollView().Style(s.MaxHeight(180), s.Padding(10, 12), s.Radius(10), s.Background(quiet)).Children(func() {
					ui.Text(x.ask.Text).Style(normal).Selectable()
				})
			})
			ui.Show(func() bool { return x.wrong.Get() != "" }, func() { ui.Text(x.wrong.Get).Style(small, s.TextColor(red)) })
			ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(4, 0, 0, 0)).Children(func() {
				// Return never agrees by itself: the yes takes a move first.
				button(m.T.Cancel, nil, plain, shut).Focus()
				button(t.Yes, nil, primary, func() { m.share(x) }).Disabled(func() bool { return x.busy.Get() || written() == "" })
			})
		})
	})
}

func (m *Model) share(x *sharing) {
	work, until := strings.TrimSpace(x.work.Peek()), shareUntil(time.Now(), x.days.Peek())
	x.busy.Set(true)
	x.wrong.Set("")
	go func() {
		err := m.svc.Share(context.Background(), x.ask, work, until)
		m.post(func() {
			x.busy.Set(false)
			switch {
			case errors.Is(err, desk.ErrNever):
				x.wrong.Set(m.T.Same.Never)
				return
			case errors.Is(err, desk.ErrNotOwner):
				x.wrong.Set(m.T.Same.NotYou)
				return
			}
			m.sharing.Set(nil)
			if err != nil {
				m.fail(err)
				return
			}
			m.say(ui.Toast{Title: m.T.Same.Done})
		})
	}()
}
