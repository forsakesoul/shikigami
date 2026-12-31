package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// noMore lists what the user said no to, each with a way to have it asked or
// noted again. It is closed at first: hardly anybody needs it.
func (w *webbing) noMore() {
	t, l, open := w.T.NoMore, w.T.Learn, ui.NewSignal(false)
	at := func() desk.Declined { return w.web().Declined }
	many := func() int { return len(at().List) + at().Old }
	ui.Show(func() bool { return many() > 0 }, func() {
		ui.Column().Style(card).Children(func() {
			setting(t.Title, func() string { return t.Sub(many()) }, func() {
				button(func() string {
					if open.Get() {
						return l.Shut
					}
					return l.See
				}, nil, plain, func() { open.Set(!open.Peek()) }).Label(l.See + " " + t.Title)
			})
			ui.Show(open.Get, func() {
				ui.For(func() []desk.NoMore { return at().List }, func(x desk.NoMore) desk.NoMore { return x }, func(x desk.NoMore) {
					says := t.Says[x.Kind]
					if says == nil {
						return
					}
					text := says(x.Name, x.Other)
					line()
					ui.Row().Style(s.Gap(12), s.Padding(8, 12, 8, 16), s.Align(s.Center)).Children(func() {
						ui.Text(text).Style(normal, s.Grow(1), s.Basis(0), s.MinWidth(0))
						button(t.Back, nil, plain, func() { w.note(desk.Action{Do: desk.NoteAgain, ID: x.ID}) }).Label(t.Back + " " + text).Disabled(w.locked)
					})
				})
				ui.Show(func() bool { return at().Old > 0 }, func() {
					line()
					ui.Text(func() string { return t.Old(at().Old) }).Style(small, s.Padding(10, 16))
				})
			})
		})
	})
}
