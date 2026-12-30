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
		on, busy, soon, held bool
		trouble              string
	}
	now := func() stand {
		x := w.snap.Get()
		l := x.Learning
		// Somebody named in another app may wait for it too.
		st := stand{on: l.On, trouble: w.learnTrouble()}
		if l.On && w.held(desk.Lark) {
			st.held, st.trouble = true, ""
		}
		st.busy = l.On && !st.held && st.trouble == "" && l.Total > 0
		st.soon = l.On && !st.held && st.trouble == "" && !st.busy && l.Last.IsZero()
		return st
	}
	do := func(v desk.Verb) func() { return func() { w.Do(desk.Action{Do: v, App: desk.Lark}) } }
	say := func(text func() string, bad bool) {
		e := ui.Text(text).Style(small, s.NoWrap(true))
		if bad {
			e.Style(s.TextColor(s.Palette.Danger))
		}
	}
	ui.Row().Style(s.Gap(8), s.Align(s.Center), s.NoShrink(true), s.Wrap(true), s.MaxWidth(s.Fill)).Children(func() {
		ui.DynamicOn(now, func(x stand) {
			switch {
			case x.held:
				say(w.heldText, false)
				w.goOnButton()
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
						return t.SoonRead
					}
					return dotted(t.Progress(w.progress()), w.T.Learn.Waits[w.snap.Get().Learning.Why])
				}, false)
				button(t.Halt, nil, plain, do(desk.StopRead)).Disabled(w.locked)
			default:
				say(func() string {
					l := w.snap.Get().Learning
					if l.Nothing {
						return w.T.Learn.Nothing(w.ago(l.Last)())
					}
					return t.LastRead(w.ago(l.Last)())
				}, false)
				button(t.ReadOn, nil, plain, do(desk.ReadNow)).Disabled(w.locked)
			}
		})
		w.guessButton(func() { w.circle.Set(0); w.query.Set(""); w.edit.Set(""); w.chosen.Set("") })
		if !onPhone {
			button(t.ReadWhat, icons.ChevronDown, plain, nil).Disabled(w.locked).Menu(func(menu *ui.Menu) { ui.Untrack(func() bool { w.readWhat(menu); return true }) })
		}
	})
}

// readWhat lists every place that can be read, with what is on. For the other
// chat apps it leads to where the people are named: nobody else there is read.
func (w *webbing) readWhat(menu *ui.Menu) {
	t, x := w.T.Net, w.snap.Get()
	do := desk.Learn
	if x.Learning.On {
		do = desk.StopRead
	}
	menu.Item(w.T.KeepLearning).Checked(x.Learning.On).Disabled(w.appless()).OnClick(func() { w.Do(desk.Action{Do: do, App: desk.Lark}) })
	for _, a := range w.learnApps() {
		n := len(w.studied(a))
		menu.Item(dotted(t.Apps[string(a)], t.Picked(n))).Checked(n > 0).OnClick(w.toLearning)
	}
	if len(w.site().Accounts) > 0 {
		menu.Item(t.FansFrom).Checked(true).OnClick(w.toLearning)
	}
	menu.Item(dotted(t.Apps["mail"], t.NotRead)).Disabled(true)
}
