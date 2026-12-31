package view

import (
	"context"
	"log"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// What the calendars of this Mac hold is read by the app itself, when the user
// wants it on the page of dates. It goes to no service, no AI and no phone.

// withMac adds it to days, without what stands there already.
func (m *Model) withMac(x desk.Agenda, from time.Time, days int) desk.Agenda {
	got, err := m.MacEvents(context.Background(), from, from.AddDate(0, 0, days))
	if err != nil {
		log.Println("calendar of this mac:", err)
		return x
	}
	x.Events = slices.Clone(x.Events)
	for _, e := range got {
		title := strings.TrimSpace(e.Title)
		same := func(o desk.Event) bool {
			return strings.TrimSpace(o.Title) == title && o.Day == e.Day && (e.Day != "" || o.From.Equal(e.From))
		}
		found := func(p desk.Agreed) bool {
			return strings.TrimSpace(p.Title) == title && (e.Day != "" && p.Day == e.Day || e.Day == "" && p.At.Equal(e.From))
		}
		if title == "" || !slices.ContainsFunc(x.Events, same) && !slices.ContainsFunc(x.Plans, found) {
			x.Events = append(x.Events, e)
		}
	}
	return x
}

func (m *Model) showMac(on bool) {
	m.MacShown.Set(on)
	m.KeepMac(on)
	if on && m.MacAccess.Peek() == "unasked" {
		m.AskMac()
	}
	m.readAgenda(nil)
}

// macSwitch is where it is turned on and off.
func (m *Model) macSwitch() {
	t := m.T.Dates
	setting(t.MacTitle, t.MacOwn, func() { m.toggle(t.MacTitle, m.MacShown.Get, m.showMac) })
}

// macMissing says above the days why the user's own do not show, with the
// button that changes it. Who has Lark connected sees theirs from there.
func (m *Model) macMissing() {
	if m.MacEvents == nil {
		return
	}
	ui.DynamicOn(func() string {
		switch access := m.MacAccess.Get(); {
		case m.MacShown.Get() && (access == "unasked" || access == "denied"):
			return access
		case !m.MacShown.Get() && !m.agenda.Get().Of.IsZero() && !m.agenda.Get().Got.Lark:
			return "off"
		}
		return ""
	}, func(why string) {
		if why == "" {
			return
		}
		t := m.T.Dates
		ui.Row().Style(s.Gap(8), s.Padding(0, 4), s.Align(s.Center)).Children(func() {
			ui.Icon(icons.CalendarDays).Style(s.Width(14), s.Height(14), s.TextColor(map[bool]s.Color{true: gray, false: amber}[why == "off"]), s.NoShrink(true))
			ui.Text(t.MacLacks[why]).Style(small, s.Grow(1), s.MinWidth(0))
			if why == "off" {
				button(t.MacShow, nil, plain, func() { m.showMac(true) })
			} else {
				m.allowButton(why, plain, func() { m.AskMac() })
			}
		})
	})
}
