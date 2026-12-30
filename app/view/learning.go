package view

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// held tells that learning in that app waits for the end of a pause.
func (m *Model) held(a desk.App) bool {
	l := m.snap.Get().Learning
	return a == desk.Lark && l.Why == "paused" || l.Waits[a] == "paused"
}

func (m *Model) heldText() string { return m.T.Learn.Held(m.snap.Get().Paused) }

// goOn ends the pause, also one that not every app is in.
func (m *Model) goOn() { m.Do(desk.Action{Do: desk.Resume}) }

func (m *Model) goOnButton() { button(m.T.ResumeAll, nil, plain, m.goOn).Disabled(m.locked) }

// learnTrouble is what keeps it from reading, by the key of Net.Troubles.
func (m *Model) learnTrouble() string {
	x := m.snap.Get()
	if x.Learning.On && (x.Fault == desk.Stopped || x.Fault == desk.LarkOffline && !m.noLark()) {
		return string(x.Fault)
	}
	return x.Learning.Trouble
}

// learnSetting is the switch for the learning, with what came of it.
func (m *Model) learnSetting() {
	t, at := m.T, func() desk.Learning { return m.snap.Get().Learning }
	paused := func() bool { return at().On && m.held(desk.Lark) }
	setting(t.KeepLearning, func() string {
		l, why := at(), m.learnTrouble()
		switch {
		case m.appless():
			return t.Apps.LearnOnly
		case !l.On:
			return t.LearnOff
		case paused():
			return m.heldText()
		case why != "":
			return m.ai(t.Net.Troubles[why])
		case l.Total > 0:
			return dotted(t.Reading(l.Done, l.Total), t.Learn.Waits[l.Why])
		case l.Last.IsZero():
			return t.LearnSoon
		case l.Nothing:
			return t.Learn.Nothing(m.ago(l.Last)())
		}
		return t.Learned(m.ago(l.Last)())
	}, func() {
		ui.Row().Style(s.Gap(8), s.Align(s.Center), s.NoShrink(true)).Children(func() {
			ui.Show(paused, m.goOnButton)
			ui.Show(func() bool { return !m.appless() }, func() {
				m.toggle(t.KeepLearning, func() bool { return at().On }, m.pair(desk.Learn, desk.StopRead, desk.Lark))
			})
		})
	})
}

// guessed is how much on a card was read out of chats and waits for the user.
func guessed(parts []desk.Part, duties []desk.Duty) (n int) {
	for _, p := range parts {
		if !p.Sure && p.Text != "" && p.By == "read" {
			n++
		}
	}
	for _, d := range duties {
		if !d.Sure && d.ID != "" {
			n++
		}
	}
	return n
}

func guessedOf(k desk.Known) (n int) {
	for _, x := range k.Sides {
		n += guessed(x.Parts, x.Duties)
	}
	return n
}

func (m *Model) guessedMine() int { return guessed(m.web().Me, m.web().Mine) }

func (m *Model) guesses() int {
	n := m.guessedMine()
	for _, k := range m.web().People {
		n += guessedOf(k)
	}
	return n
}

// unsure tells that the list has only those with a guess to confirm.
func (m *Model) unsure() bool { return m.onlyGuesses.Get() && m.guesses() > 0 }

// guessButton says how many guesses wait, and lists whom they are about.
func (m *Model) guessButton(before func()) {
	ui.DynamicOn(func() string {
		switch n := m.guesses(); {
		case n == 0:
			return ""
		case m.onlyGuesses.Get():
			return m.T.Learn.Everyone
		default:
			return m.T.Learn.Guesses(n)
		}
	}, func(text string) {
		if text == "" {
			return
		}
		button(text, nil, plain, func() {
			if m.onlyGuesses.Peek() {
				m.onlyGuesses.Set(false)
				return
			}
			before()
			m.peopleTab.Set(1)
			m.onlyGuesses.Set(true)
		})
	})
}
