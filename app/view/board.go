package view

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// waiting is how many things wait for the user's word.
func (m *Model) waiting() int {
	x := m.snap.Get()
	return len(due(x.Asks)) + len(x.Blocked) + len(x.Awaits)
}

// halted is a session that the AI's own check stopped. It is answered in its
// tab and nowhere else: this must not become a way around that check.
func (m *Model) halted(b desk.Halted) { m.inTab(icons.Hand, m.T.Board.Stopped(b.Name), b, false) }

// awaiting is a session that ended its turn and said what it needs.
// Its choices are buttons, and anything else can be written.
func (m *Model) awaiting(b desk.Halted) {
	if !b.Can {
		m.inTab(icons.SquareTerminal, m.T.Board.Asks(b.Name), b, true)
		return
	}
	t := m.T.Board
	say := func(text string) {
		if text = strings.TrimSpace(text); text != "" {
			m.Do(desk.Action{Do: desk.SayWait, ID: b.ID, Name: b.Name, Tag: strconv.FormatInt(b.At.UnixMilli(), 10), Text: text})
		}
	}
	ui.Column().Children(func() {
		m.inTab(icons.SquareTerminal, t.Asks(b.Name), b, true)
		ui.Column().Style(s.Padding(0, 16, 12, 60), s.Gap(8)).Children(func() {
			if b.Picks != "" {
				ui.Column().Style(s.Gap(6), s.Align(s.Start)).Children(func() {
					for _, p := range strings.Split(b.Picks, "\n") {
						button(p, nil, plain, func() { say(p) }).Style(s.MaxWidth(s.Percent(100))).Disabled(m.locked)
					}
				})
			}
			draft := m.answer("tab:" + b.ID)
			ui.Row().Style(s.Gap(8), s.Align(s.End)).Children(func() {
				ui.TextArea(draft).Lines(1, 5).Placeholder(t.Answer).Label(t.Answer+" "+b.Name).
					Style(s.Grow(1), s.MinWidth(0), s.MinHeight(0), s.FontSize(13))
				button(t.Send, icons.Send, plain, func() { say(draft.Peek()) }).Label(t.Send + " " + b.Name).
					Disabled(func() bool { return m.locked.Get() || strings.TrimSpace(draft.Get()) == "" })
			})
		})
	})
}

func (m *Model) inTab(icon *ui.SVG, title string, b desk.Halted, over bool) {
	ui.Row().Style(row).Children(func() {
		glyph(icon, toneWait, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Row().Style(s.Gap(6)).Children(func() {
				ui.Text(title).Style(strong, oneLine)
				ui.Text(m.ago(b.At)).Style(small, s.NoWrap(true), s.NoShrink(true))
			})
			ui.Text(b.Text).Style(small, s.MaxLines(2))
		})
		if over {
			button(m.T.Board.Seen, nil, plain, func() { m.Do(desk.Action{Do: desk.SeenWait, ID: b.ID, Name: b.Name}) }).Label(m.T.Board.Seen + " " + b.Name).Disabled(m.locked)
		}
		if !onPhone { // its tab is on the Mac
			button(m.T.GoTo, nil, primary, func() { m.Do(desk.Action{Do: desk.Open, ID: b.ID, Name: b.Name}) }).Label(m.T.GoTo + " " + b.Name)
		}
	})
}

// boardRows is how many show before the user asks for all.
const boardRows = 5

// board is what is not finished, whatever waits longest first.
func (m *Model) board() {
	t, whole := m.T.Board, ui.NewSignal(false)
	of := func() []desk.Pending { return m.snap.Get().Board }
	// Nothing is for the user to do about what waits for somebody else.
	late := func(x desk.Pending) bool { return !x.Due.IsZero() && !m.now.Get().Before(x.Due) }
	theirs := func(x desk.Pending) bool { return x.Waits != "" && x.Waits != "me" && !x.Answered && !late(x) }
	shown := func() []desk.Pending {
		l := of()
		if whole.Get() {
			return l
		}
		l = slices.DeleteFunc(slices.Clone(l), theirs)
		return l[:min(boardRows, len(l))]
	}
	rest := func() string {
		n := 0
		for _, x := range of() {
			if theirs(x) {
				n++
			}
		}
		if len(of())-len(shown()) == n {
			return t.OnOthers(n)
		}
		return t.More(len(of()) - len(shown()))
	}
	key := func(x desk.Pending) string {
		return fmt.Sprint(x.ID, x.What, x.Session, x.Waits, x.Since.Unix(), x.Next, x.Answered, x.For, x.Ready, x.Due.Unix())
	}
	ui.Show(func() bool { return len(of()) > 0 }, func() {
		section(t.Title, func() {
			ui.For(shown, key, func(x desk.Pending) {
				between(func() bool { l := shown(); return len(l) == 0 || key(l[0]) == key(x) })
				m.pending(x)
			})
			ui.Show(func() bool { return len(of()) > len(shown()) }, func() {
				ui.Show(func() bool { return len(shown()) > 0 }, line)
				ui.Row().Style(s.Padding(6, 4)).Children(func() {
					button(rest, icons.ChevronDown, bare, func() { whole.Set(true) })
				})
			})
		})
	})
}

func (m *Model) pending(x desk.Pending) {
	t := m.T.Board
	icon, look := icons.Hourglass, toneQuiet
	switch {
	case x.Ready:
		icon, look = icons.Send, toneWait
	case x.Answered:
		icon, look = icons.MessageCircle, toneGood
	case x.Waits == "me":
		look = toneWait
	case x.Waits == "":
		icon, look = icons.SquareTerminal, toneAccent
	}
	ui.Row().Style(row).Children(func() {
		glyph(icon, look, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(x.What).Style(strong, oneLine)
			ui.Text(func() string {
				next := ""
				if !x.Due.IsZero() && !m.now.Get().Before(x.Due) {
					next = t.Late
				}
				if x.Next != "" {
					next = t.Next(x.Next)
				}
				return dotted(t.Waits(x), m.ago(x.Since)(), x.From, next)
			}).Style(small, oneLine)
		})
		if x.ID != "" {
			iconButton(icons.Check, t.Tick+" "+x.What, func() { m.Do(desk.Action{Do: desk.Tick, ID: x.ID, Name: x.What}) }).Disabled(m.locked)
		}
		if x.Session != "" {
			button(m.T.GoTo, nil, plain, func() { m.Do(desk.Action{Do: desk.Open, ID: x.Session, Name: x.From}) }).Label(m.T.GoTo + " " + x.From)
		}
	})
}
