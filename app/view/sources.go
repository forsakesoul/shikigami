package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// study is the switch for reading the WeChat chat with somebody.
func (w *webbing) study(now func() desk.Side) {
	x := ui.Untrack(now)
	w.toggle(w.T.Net.Study+" "+x.Name, func() bool { l := now().Learn; return l != nil && l.On }, func(on bool) {
		text := "off"
		if on {
			text = "on"
		}
		w.note(desk.Action{Do: desk.NoteLearn, ID: x.Key, Text: text})
	})
}

// sources is where the notes about people come from, and what of it is on.
func (w *webbing) sources() {
	t, m := w.T.Net, w.Model
	at := m.snap.Get
	section(t.From, func() {
		setting(t.YouSaid, t.YouSaidSub, func() {})
		line()
		setting(m.T.KeepLearning, func() string {
			l := at().Learning
			switch {
			case !l.On:
				return m.T.LearnOff
			case l.Total > 0:
				return m.T.Reading(l.Done, l.Total)
			case l.Last.IsZero():
				return m.T.LearnSoon
			}
			return m.T.Learned(m.ago(l.Last)())
		}, func() {
			m.toggle(m.T.KeepLearning, func() bool { return at().Learning.On }, m.pair(desk.Learn, desk.StopRead, desk.Lark))
		})
		line()
		setting(t.Book, t.BookSub, func() {})
		// Those whose WeChat is read.
		named := func() []string {
			var out []string
			for _, k := range w.web().People {
				for _, x := range k.Sides {
					if x.Learn != nil && x.Learn.On {
						out = append(out, x.Key)
					}
				}
			}
			return out
		}
		ui.Show(func() bool { return w.canStudy() }, func() {
			line()
			setting(t.Study, t.WeChatSub, func() {})
			ui.For(named, func(k string) string { return k }, func(key string) {
				now := func() desk.Side {
					return find(w.web().People, func(k desk.Known) bool { return k.Side(key).Key != "" }).Side(key)
				}
				line()
				ui.Row().Style(row, s.Padding(10, 16, 10, 32)).Children(func() {
					w.portrait(key, ui.Untrack(now).Name, false, 26)
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Text(func() string { return now().Name }).Style(strong, oneLine)
						ui.Text(func() string {
							if l := now().Learn; l != nil && !l.Last.IsZero() {
								return m.T.Learned(m.ago(l.Last)())
							}
							return t.Never
						}).Style(small, oneLine)
					})
					w.study(now)
				})
			})
		})
		ui.Show(func() bool { return at().Douyin != nil }, func() {
			line()
			setting(t.FansFrom, t.FansSub, func() {})
		})
	})
}

// canStudy tells whether there is a WeChat to read.
func (w *webbing) canStudy() bool {
	for _, k := range w.web().People {
		for _, x := range k.Sides {
			if x.Learn != nil {
				return true
			}
		}
	}
	return false
}
