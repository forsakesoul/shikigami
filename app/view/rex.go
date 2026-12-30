package view

import (
	"context"
	"errors"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// rexItem is Rex among what is recommended; without an ID where it is there
// already, cannot be installed or shikigami is too old to say.
func (m *Model) rexItem() desk.Extra {
	x := find(m.more().Items, func(x desk.Extra) bool { return x.ID == "rex" })
	if canGet(x) && m.snap.Get().Rex {
		return desk.Extra{} // installed by hand meanwhile
	}
	return x
}

// canGetRex tells whether an action that needs Rex may offer it.
func (m *Model) canGetRex() bool { x := m.rexItem(); return x.ID != "" && x.State != "here" }

// withoutRex tells whether shikigami finds another way for what Rex would show:
// it offers Rex, or opens the terminal of the system.
func (m *Model) withoutRex() bool { x := m.snap.Get(); return x.Extras != nil && !x.Rex }

// offerRex is the card on the overview and on top of the sessions. It goes
// with the first no, and once the user knows what comes after the installation.
func (m *Model) offerRex() {
	w := m.T.Extras
	ui.Show(func() bool {
		x := m.rexItem()
		switch x.State {
		case "":
			return false
		case "missing":
			return !x.Declined
		case "here":
			return !m.rexKnown.Get()
		}
		return true
	}, func() {
		ui.Column().Style(card, s.Padding(16, 18), s.Gap(12)).Children(func() {
			ui.Row().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				glyph(icons.SquareTerminal, toneAccent, 40)
				ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(4)).Children(func() {
					ui.Text(func() string {
						if m.rexItem().State == "here" {
							return w.RexNow
						}
						return w.Rex
					}).Style(heading)
					m.aboutRex()
				})
			})
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true), s.Justify(s.End)).Children(func() {
				ui.DynamicOn(func() bool { return m.rexItem().State == "here" }, func(here bool) {
					if here {
						button(w.Known, nil, plain, func() { m.rexKnown.Set(true) })
						button(w.OpenRex, icons.ExternalLink, primary, func() {
							m.rexKnown.Set(true)
							m.Do(desk.Action{Do: desk.OpenRex})
						}).Disabled(m.locked)
						return
					}
					m.rexTerms()
					ui.Show(func() bool { x := m.rexItem(); return canGet(x) && !x.Declined }, func() {
						button(w.No, nil, plain, func() { m.Do(desk.Action{Do: desk.NoRex}) }).Label(w.No + " Rex").Disabled(m.locked)
					})
					m.getRex()
				})
			})
		})
	})
}

// aboutRex says what it is for and what installing it means, how far it is, and
// what comes next.
func (m *Model) aboutRex() {
	w := m.T.Extras
	ui.Text(func() string {
		x := m.rexItem()
		if x.State == "here" {
			return x.Next
		}
		return x.Line
	}).Style(small)
	ui.Show(func() bool { x := m.rexItem(); return x.ID != "" && x.State != "here" }, func() {
		ui.Text(func() string { x := m.rexItem(); return dotted(x.Note, w.Size(x.MB)) }).Style(small)
	})
	ui.Show(func() bool { return m.rexItem().State == "failed" }, func() {
		ui.Text(func() string { return w.Faults[m.rexItem().Fault] }).Style(small, s.TextColor(red))
	})
}

func (m *Model) rexTerms() {
	link := ui.Untrack(m.rexItem).Link
	if link != "" {
		button(m.T.Extras.Terms, icons.ExternalLink, bare, func() { openLink(link) }).Label(m.T.Extras.Terms + " Rex")
	}
}

// getRex is the button, or how far it is.
func (m *Model) getRex() {
	w := m.T.Extras
	ui.Show(func() bool { x := m.rexItem(); return x.State == "waits" || x.State == "works" }, func() {
		ui.Spinner().Style(s.Width(16), s.Height(16))
		ui.Text(func() string {
			switch x := m.rexItem(); {
			case x.State == "waits":
				return w.Waits
			case x.Percent > 0:
				return dotted(w.Works, w.Percent(x.Percent))
			}
			return w.Works
		}).Style(small, s.NoWrap(true))
	})
	ui.Show(func() bool { return canGet(m.rexItem()) }, func() {
		button(func() string {
			if m.rexItem().State == "failed" {
				return w.Again
			}
			return w.GetRex
		}, icons.Download, primary, func() { m.Do(desk.Action{Do: desk.GetExtras, Text: "rex"}) }).
			Disabled(func() bool { return m.locked.Get() || m.more().Busy })
	})
}

// wantsRex keeps an action that failed for want of Rex, and offers it. False
// where that is not what went wrong, or it cannot be installed.
func (m *Model) wantsRex(a desk.Action, err error) bool {
	if !errors.Is(err, desk.ErrNoRex) || !ui.Untrack(m.canGetRex) {
		return false
	}
	m.rexFor.Set(&a)
	return true
}

// rexDialog is over an action that needs Rex. The action goes on by itself once
// Rex is there, unless the user closed this.
func (m *Model) rexDialog() {
	w := m.T.Extras
	ui.DialogFor(m.rexFor, func(_ *desk.Action, panel ui.Element) {
		panel.Label(w.Needs).Style(s.Width(460), s.Padding(24), s.Gap(8), s.Radius(14))
		ui.Text(w.Needs).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.LineHeight(1.45))
		ui.Text(w.NeedsSub).Style(normal, s.TextColor(s.Palette.TextMuted))
		m.aboutRex()
		ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Justify(s.End), s.Margin(12, 0, 0, 0)).Children(func() {
			m.rexTerms()
			ui.Spacer()
			button(m.T.Cancel, nil, plain, func() { m.rexFor.Set(nil) }).Focus()
			m.getRex()
		})
	})
	ui.Watch(func() bool { return m.rexFor.Get() != nil && m.rexItem().State == "here" }, func(now, _ bool) {
		if a := m.rexFor.Peek(); now && a != nil {
			m.rexFor.Set(nil)
			m.afterRex(*a)
		}
	})
}

// afterRex opens Rex, so that there is something to show the tab in, and does
// what waited for it.
func (m *Model) afterRex(a desk.Action) {
	go func() {
		_, err := m.svc.Do(context.Background(), desk.Action{Do: desk.OpenRex})
		m.post(func() {
			if err != nil {
				m.fail(err)
				return
			}
			m.Do(a)
		})
	}()
}
