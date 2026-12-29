package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// reading is where the reading of chats stands, always in the same place: a
// button to begin, how far it is and one to stop, or when it was and one to
// do it again. What keeps it from reading is said here too.
func (w *webbing) reading() {
	t := w.T.Net
	type stand struct {
		on, busy, soon bool
		trouble        string
	}
	now := func() stand {
		x := w.snap.Get()
		l := x.Learning
		st := stand{on: l.On, trouble: l.Trouble}
		switch {
		case !l.On:
			st.trouble = ""
		case x.Fault == desk.LarkOffline || x.Fault == desk.Stopped:
			st.trouble = string(x.Fault)
		}
		st.busy = l.On && st.trouble == "" && l.Total > 0
		st.soon = l.On && st.trouble == "" && !st.busy && l.Last.IsZero()
		return st
	}
	do := func(v desk.Verb) func() { return func() { w.Do(desk.Action{Do: v, App: desk.Lark}) } }
	say := func(text func() string, bad bool) {
		e := ui.Text(text).Style(small, s.NoWrap(true))
		if bad {
			e.Style(s.TextColor(s.Palette.Danger))
		}
	}
	ui.Row().Style(s.Gap(8), s.Align(s.Center), s.NoShrink(true)).Children(func() {
		ui.DynamicOn(now, func(x stand) {
			switch {
			case !x.on: // meet() offers it
			case x.trouble != "":
				say(func() string { return w.ai(t.Troubles[x.trouble]) }, true)
				if x.trouble == string(desk.LarkOffline) || x.trouble == string(desk.Stopped) {
					button(w.T.FaultFix[desk.Fault(x.trouble)], nil, plain, do(desk.Retry)).Disabled(w.locked)
				} else {
					button(t.TryAgain, nil, plain, do(desk.ReadNow)).Disabled(w.locked)
				}
			case x.busy, x.soon:
				say(func() string {
					if x.soon {
						return t.SoonRead
					}
					return t.Progress(w.progress())
				}, false)
				button(t.Halt, nil, plain, do(desk.StopRead)).Disabled(w.locked)
			default:
				say(func() string { return t.LastRead(w.ago(w.snap.Get().Learning.Last)()) }, false)
				button(t.ReadOn, nil, plain, do(desk.ReadNow)).Disabled(w.locked)
			}
		})
		ui.Show(func() bool {
			return w.snap.Get().Learning.On && w.peopleTab.Get() != 4 && w.friendly() && len(w.studied()) == 0
		}, func() { button(t.MeetWeChat, nil, plain, w.toLearning) })
	})
}
