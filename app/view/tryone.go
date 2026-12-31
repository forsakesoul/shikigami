package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// tryOne writes a first draft at the end of the first use, for a message that
// is there already. It is shown and cannot be sent.
func (m *Model) tryOne() {
	ui.DynamicOn(func() desk.Sample {
		if x := m.snap.Get().Try; x != nil {
			return *x
		}
		return desk.Sample{}
	}, func(x desk.Sample) {
		if x.State == "" {
			return
		}
		t, doing := m.T.First, ""
		switch {
		case x.State == "look":
			doing = t.TryLook
		case x.Slow:
			doing = t.TrySlow
		case x.State == "reading":
			doing = t.TryRead
		case x.State == "writing":
			doing = t.TryBusy
		}
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
					ui.Text(t.Try).Style(strong)
					ui.Text(t.TrySub).Style(small)
				})
				do := func(v desk.Verb) func() { return func() { m.Do(desk.Action{Do: v}) } }
				switch {
				case doing != "":
					ui.Spinner().Style(s.Width(16), s.Height(16))
				case x.State == "ready":
					button(t.TryDo, nil, primary, do(desk.TryOne)).Disabled(m.locked)
				case x.Trouble != "":
					button(t.TryAgain, icons.RefreshCw, plain, do(desk.TryOne)).Disabled(m.locked)
				default:
					button(t.TryNext, icons.RefreshCw, plain, do(desk.TryNext)).Disabled(m.locked)
				}
			})
			from := t.TryMade
			if !x.Made {
				from = dotted(x.Name, m.T.Net.Apps[string(x.App)], m.ago(x.At)())
			}
			if x.Text != "" {
				sample(from, x.Text, toneQuiet)
			}
			switch {
			case doing != "":
				ui.Text(doing).Style(small)
			case x.Trouble != "":
				ui.Text(t.TryFail).Style(small)
			case x.Draft != "":
				sample(t.TryDraft, x.Draft, toneAccent)
			case x.State == "draft":
				ui.Text(dotted(t.TryNone, x.Why)).Style(small)
			}
		})
	})
}

func sample(from, text string, look tone) {
	ui.Column().Style(s.Gap(4)).Children(func() {
		ui.Text(from).Style(small)
		ui.Column().Style(s.Padding(9, 12), s.Radius(10), s.Background(look.tint), s.AlignSelf(s.Start)).Children(func() { ui.Text(text).Style(normal) })
	})
}
