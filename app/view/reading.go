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
		case r.App == desk.Lark && m.larkAway() != "":
			r.State, r.Why = "wait", "unread"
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

// counts tells that the chats are only counted now, which takes no AI.
func counts(r desk.Reading) bool {
	return r.On && r.App != desk.Lark && r.Of == "chats" && r.Total > 0
}

func (m *Model) countsNow(r desk.Reading) string {
	return dotted(m.T.Learn.Counting(m.T.Net.Apps[string(r.App)], min(r.Done+1, r.Total), r.Total), m.shownBy(r))
}

func (m *Model) shownBy(r desk.Reading) string {
	if r.Shown == 0 {
		return ""
	}
	return m.T.Learn.Shown(r.Shown)
}

// backTo is how far back an app goes, in a sentence.
func (m *Model) backTo(r desk.Reading) string {
	d, err := time.ParseInLocation(time.DateOnly, r.Since, time.Local)
	switch {
	case err != nil || !r.On:
		return ""
	case r.App == desk.WeChat:
		return m.T.Learn.Since(m.T.Leaves.Day(d))
	}
	return m.T.Learn.SinceIn(m.T.Net.Apps[string(r.App)], m.T.Leaves.Day(d))
}

// far is how much of it was read, and nothing while that is not known.
func (m *Model) far(r desk.Reading) string {
	switch {
	case r.Total == 0:
		return ""
	case r.Of == "people":
		return m.T.Learn.People(r.Done, r.Total)
	case counts(r):
		return dotted(m.T.Learn.Counted(r.Done, r.Total), m.shownBy(r))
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
	case "hidden":
		return m.T.Hide.Why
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

// stillToRead is what more can be read about at once, if the user wants that.
func (m *Model) stillToRead(r desk.Reading) string {
	switch {
	case r.Asks > 0:
		return m.T.Learn.MoreToday(r.Asks)
	case r.More > 0:
		return m.T.Learn.Rest(r.More)
	}
	return ""
}

// takes is how much of the AI that uses, and how much there is.
func (m *Model) takes(r desk.Reading) string {
	l := m.T.Learn
	switch {
	case r.First == 0 && r.Asks > 0:
		return l.MoreSub(r.Asks)
	case r.First == 0:
		return ""
	case r.Until.IsZero():
		return l.Takes(r.First)
	}
	return dotted(l.Takes(r.First), l.Spare(r.Spare, m.at(r.Until)))
}

// readsNow is whom the AI reads about.
func (m *Model) readsNow(r desk.Reading) string {
	if r.Now == "" {
		return ""
	}
	return m.T.Learn.Now(r.Now)
}

// readingText is the sentence below the name of an app.
func (m *Model) readingText(r desk.Reading) string {
	if n := r.Lost; n > 0 && r.State != "off" {
		r.Lost = 0
		return dotted(m.readingText(r), m.T.Learn.Lost(n))
	}
	l := m.T.Learn
	switch r.State {
	case "read":
		if r.Total == 0 {
			return l.Begun
		}
		left := ""
		if r.Minutes > 0 {
			left = l.Left(r.Minutes)
		}
		if counts(r) {
			return dotted(m.countsNow(r), left)
		}
		return dotted(m.readsNow(r), m.far(r), left)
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
		var now []string
		for _, r := range rs {
			if counts(r) {
				r.Shown = 0 // there is little room, and the page shows them
				now = append(now, m.countsNow(r))
			}
		}
		if len(now) > 0 {
			return dotted(now...), false
		}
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
