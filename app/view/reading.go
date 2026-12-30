package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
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
		case !l.On: // somebody named in another app may wait for it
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
			case !x.on && x.trouble == "": // meet() offers it
			case x.trouble != "":
				say(func() string { return w.ai(t.Troubles[x.trouble]) }, true)
				if x.trouble == string(desk.LarkOffline) && !onPhone {
					button(w.T.FaultFix[desk.LarkOffline], nil, plain, func() { w.connect(desk.Lark) }).Disabled(w.locked)
				} else if x.trouble == string(desk.LarkOffline) || x.trouble == string(desk.Stopped) {
					button(w.T.FaultFix[desk.Fault(x.trouble)], nil, plain, do(desk.Retry)).Disabled(w.locked)
				} else {
					if x.trouble != "quota" && x.trouble != "failed" && !onPhone {
						button(w.T.AI.HowTo, nil, plain, func() { w.Go(pageSettings) })
					}
					if !x.on {
						return
					}
					button(t.TryAgain, nil, plain, do(desk.ReadNow)).Disabled(w.locked)
				}
			case x.busy, x.soon:
				say(func() string {
					if x.soon {
						return dotted(t.Apps["lark"], t.SoonRead)
					}
					return dotted(t.Apps["lark"], t.Progress(w.progress()))
				}, false)
				button(t.Halt, nil, plain, do(desk.StopRead)).Disabled(w.locked)
			default:
				say(func() string { return dotted(t.Apps["lark"], t.LastRead(w.ago(w.snap.Get().Learning.Last)())) }, false)
				button(t.ReadOn, nil, plain, do(desk.ReadNow)).Disabled(w.locked)
			}
		})
		if !onPhone {
			button(t.ReadWhat, icons.ChevronDown, plain, nil).Disabled(w.locked).Menu(func(menu *ui.Menu) { ui.Untrack(func() bool { w.readWhat(menu); return true }) })
		}
	})
}

// readWhat lists every place that can be read, with what is on. For the other
// chat apps it leads to where the people are named: nobody else there is read.
func (w *webbing) readWhat(menu *ui.Menu) {
	t, x := w.T.Net, w.snap.Get()
	lark := desk.Learn
	if x.Learning.On {
		lark = desk.StopRead
	}
	menu.Item(t.Apps["lark"]).Checked(x.Learning.On).Disabled(x.NoLark()).OnClick(func() { w.Do(desk.Action{Do: lark, App: desk.Lark}) })
	for _, a := range w.learnApps() {
		n := len(w.studied(a))
		menu.Item(dotted(t.Apps[string(a)], t.Picked(n))).Checked(n > 0).OnClick(w.toLearning)
	}
	if x.Douyin != nil {
		menu.Item(t.FansFrom).Checked(true).OnClick(w.toLearning)
	}
	menu.Item(dotted(t.Apps["mail"], t.NotRead)).Disabled(true)
}
