package view

import (
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// readings is where the reading is in each app. What keeps all of it from
// going on is known before the service says so.
func (m *Model) readings() []desk.Reading {
	x := m.snap.Get()
	out := slices.Clone(m.web().Readings)
	for i := range out {
		r := &out[i]
		if !r.On {
			continue
		}
		switch {
		case x.Fault == desk.Stopped:
			r.State, r.Why = "off", string(desk.Stopped)
		case x.Fault == desk.LarkOffline && r.App == desk.Lark:
			r.State, r.Why = "off", string(desk.LarkOffline)
		case x.Paused:
			r.State, r.Why = "off", "paused"
		}
	}
	return out
}

// at is a time of today by the clock, and of another day with that day.
func (m *Model) at(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	t = t.Local()
	clock, now := t.Format("15:04"), m.now.Get().Local()
	if t.Format(time.DateOnly) == now.Format(time.DateOnly) {
		return clock
	}
	return m.T.Dates.Day(t) + " " + clock
}

// far is how much of it was read, and nothing while that is not known.
func (m *Model) far(r desk.Reading) string {
	switch {
	case r.Total == 0:
		return ""
	case r.Of == "people":
		return m.T.Learn.People(r.Done, r.Total)
	}
	return m.T.Learn.Chats(r.Done, r.Total)
}

func (m *Model) goesOn(r desk.Reading) string {
	if when := m.at(r.Next); when != "" {
		return m.T.Learn.Next(when)
	}
	if r.Why == "records" { // that is part of it
		return ""
	}
	return m.T.Learn.Soon
}

// whyOff is why it is off.
func (m *Model) whyOff(r desk.Reading) string {
	l := m.T.Learn
	switch r.Why {
	case "never":
		return l.Never
	case "closed":
		return l.Closed
	case "paused":
		return m.heldText()
	case "account":
		return l.Wait(r.Why, m.T.Net.Apps[string(r.App)])
	}
	return m.ai(m.T.Net.Troubles[r.Why])
}

// readingText is the sentence below the name of an app.
func (m *Model) readingText(r desk.Reading) string {
	l := m.T.Learn
	switch r.State {
	case "read":
		if r.Total == 0 {
			return l.Begun
		}
		if r.Minutes > 0 {
			return dotted(m.far(r), l.Left(r.Minutes))
		}
		return m.far(r)
	case "wait":
		return dotted(l.Wait(r.Why, m.T.Net.Apps[string(r.App)]), m.goesOn(r), m.far(r))
	case "done":
		return l.Known(r.Known, m.at(r.Last))
	}
	if r.Named > 0 && !r.On {
		return dotted(m.whyOff(r), l.Named(r.Named))
	}
	return dotted(m.whyOff(r), m.far(r))
}

// total is all the apps in one line: what is being read, else what waits, what
// stands still, or when it was done.
func (m *Model) total() (text string, bad bool) {
	l, all := m.T.Learn, m.readings()
	of := func(state string) (out []desk.Reading) {
		for _, r := range all {
			if r.On && r.State == state {
				out = append(out, r)
			}
		}
		return out
	}
	if rs := of("read"); len(rs) > 0 {
		sum := desk.Reading{Of: "chats"}
		for _, r := range rs {
			if r.Of == "people" && len(rs) == 1 {
				sum = r
			} else if r.Of != "people" {
				sum.Done, sum.Total = sum.Done+r.Done, sum.Total+r.Total
			}
		}
		return dotted(l.States["read"], m.far(sum)), false
	}
	if rs := of("wait"); len(rs) > 0 {
		first := slices.MinFunc(rs, func(a, b desk.Reading) int {
			if a.Next.IsZero() != b.Next.IsZero() {
				if a.Next.IsZero() {
					return 1
				}
				return -1
			}
			return a.Next.Compare(b.Next)
		})
		return dotted(l.States["wait"], m.goesOn(first)), false
	}
	if rs := of("off"); len(rs) > 0 {
		return dotted(l.States["off"], m.whyOff(rs[0])), rs[0].Why != "paused"
	}
	if rs := of("done"); len(rs) > 0 {
		last := slices.MaxFunc(rs, func(a, b desk.Reading) int { return a.Last.Compare(b.Last) }).Last
		if last.IsZero() {
			return l.States["done"], false
		}
		return dotted(l.States["done"], l.Total(m.at(last))), false
	}
	return "", false
}

// reading is the one line about it beside the title. It leads to where it can
// be changed.
func (w *webbing) reading() {
	type said struct {
		text string
		bad  bool
	}
	ui.Row().Style(s.Gap(8), s.Align(s.Center), s.NoShrink(true), s.Wrap(true), s.MaxWidth(s.Fill)).Children(func() {
		ui.DynamicOn(func() said { text, bad := w.total(); return said{text, bad} }, func(x said) {
			if x.text == "" { // meet() offers it
				return
			}
			ui.ButtonBase().Label(x.text).OnClick(w.toLearning).Style(s.Padding(2, 6), s.Radius(6), s.Hover(s.Background(quiet))).Children(func() {
				e := ui.Text(x.text).Style(small, oneLine)
				if x.bad {
					e.Style(s.TextColor(s.Palette.Danger))
				}
			})
		})
		ui.Show(w.unsure, func() {
			button(w.T.Learn.Everyone, nil, plain, func() { w.onlyGuesses.Set(false) })
		})
	})
}
