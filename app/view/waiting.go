package view

import (
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// KeptWaits is where a phone puts the list of who waits, for when the Mac
// cannot be reached.
type KeptWaits interface {
	Load() (list []desk.Wait, at time.Time)
	Save(list []desk.Wait, at time.Time)
	Clear()
}

func waitsOf(list []desk.Wait, idle bool) []desk.Wait {
	return slices.DeleteFunc(slices.Clone(list), func(w desk.Wait) bool { return (w.Idle != "") != idle })
}

// toWaits and toAll open the page of chats at one of its lists.
func (m *Model) toWaits() { m.chatTab.Set(0); m.Go(pageChats) }
func (m *Model) toAll()   { m.chatTab.Set(1); m.Go(pageChats) }

// waitLine is all that the Overview says of it.
func (m *Model) waitLine() {
	n := func() int { x := m.snap.Get(); return len(x.Decide) + len(waitsOf(x.Waiting, false)) }
	ui.Show(func() bool { return n() > 0 }, func() {
		ui.Row().Style(card, row).Children(func() {
			ui.Icon(icons.MessagesSquare).Style(s.Width(16), s.Height(16), s.TextColor(accent), s.NoShrink(true))
			ui.Text(func() string { return m.T.Waits.Many(n()) }).Style(strong, s.Grow(1), s.MinWidth(0))
			button(m.T.Waits.See, nil, plain, m.toWaits)
		})
	})
}

// whoWaits is who waits for the user's answer, in every chat app. First come
// those whose question has options to pick.
func (m *Model) whoWaits() {
	m.decideFor()
	m.waitList(func() []desk.Wait { return m.snap.Get().Waiting }, false)
	ui.Show(func() bool { x := m.snap.Get(); return len(x.Decide)+len(x.Waiting) == 0 }, func() {
		nothing(icons.MessagesSquare, m.T.Waits.None, m.T.Waits.NoneSub, nil)
	})
}

// keptWaits is the list as the phone saw it last. Nothing can be done with it.
func (m *Model) keptWaits(list []desk.Wait, at time.Time) {
	column(m.T.Chats, nil)
	sheet(func() {
		ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(quiet), s.NoShrink(true)).Children(func() {
			ui.Icon(icons.Unplug).Style(s.Width(16), s.Height(16), s.TextColor(gray), s.NoShrink(true))
			ui.Text(func() string { return m.T.Waits.Old(m.ago(at)()) }).Style(small, s.Grow(1), s.MinWidth(0))
			button(m.T.Failures[desk.Far].Fix, nil, bare, m.Reload)
		})
		m.waitList(func() []desk.Wait { return list }, true)
		if len(list) == 0 {
			nothing(icons.MessagesSquare, m.T.Waits.None, "", nil)
		}
	})
}

func (m *Model) waitList(all func() []desk.Wait, old bool) {
	t := m.T.Waits
	// A new message is a new row.
	rows := func(idle bool) {
		of := func() []desk.Wait { return waitsOf(all(), idle) }
		key := func(w desk.Wait) string { return string(w.App) + w.Account + w.ID + w.At.String() + w.Idle }
		ui.For(of, key, func(w desk.Wait) {
			between(func() bool { l := of(); return len(l) == 0 || key(l[0]) == key(w) })
			m.waitRow(w, old)
		})
	}
	ui.Show(func() bool { return len(waitsOf(all(), false)) > 0 }, func() {
		ui.Column().Style(card).Children(func() { rows(false) })
	})
	open := ui.NewSignal(false)
	ui.Show(func() bool { return len(waitsOf(all(), true)) > 0 }, func() {
		ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			ui.Row().Children(func() {
				ui.DynamicOn(open.Get, func(on bool) {
					icon := icons.ChevronRight
					if on {
						icon = icons.ChevronDown
					}
					button(func() string { return t.Idle(len(waitsOf(all(), true))) }, icon, bare, func() { open.Set(!on) })
				})
			})
			ui.Show(open.Get, func() { ui.Column().Style(card).Children(func() { rows(true) }) })
		})
	})
}

func (m *Model) waitRow(w desk.Wait, old bool) {
	t, c := m.T.Waits, desk.Chat{ID: w.ID, App: w.App, Account: w.Account, Name: w.Name, Scope: w.Scope, Who: w.Peer}
	said := w.Text
	if said == "" {
		kinds := m.T.WeCom.Kinds
		if said = kinds[w.Type]; said == "" {
			said = kinds["other"]
		}
	}
	if w.Who != "" {
		said = w.Who + ": " + said
	}
	ui.Row().Style(row).Children(func() {
		m.likeness(c, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(w.Name).Style(strong, oneLine)
			ui.Text(func() string { return dotted(m.T.Kind(w.App, w.Scope), w.Account, m.ago(w.From)(), t.Why[w.Idle]) }).Style(small, oneLine)
			ui.Text(said).Style(normal, s.MaxLines(3)).Selectable()
		})
		if !onPhone {
			iconButton(icons.ExternalLink, m.T.OpenChat[w.App]+" "+w.Name, m.about(c, desk.OpenChat))
		}
		if w.Idle == "" && !old {
			button(t.Skip, nil, bare, m.about(c, desk.NoAnswer)).Label(t.Skip + " " + w.Name).Disabled(m.locked)
		}
	})
}

// keep has a phone remember the list, when it changed or after a while.
func (m *Model) keep(list []desk.Wait) {
	if m.KeptWaits == nil || m.Demo || list == nil {
		return
	}
	if was, at := m.KeptWaits.Load(); time.Since(at) < time.Minute && slices.EqualFunc(was, list, func(a, b desk.Wait) bool { return a.ID == b.ID && a.At.Equal(b.At) && a.Idle == b.Idle }) {
		return
	}
	m.KeptWaits.Save(list, time.Now())
}
