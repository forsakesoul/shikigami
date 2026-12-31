package view

import (
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// While nothing waits for the user the island stays small and says one thing:
// the most important one. Beside a notch there is room for a sign. Elsewhere it
// is a small capsule below the menu bar, and no more than a line over a window
// that fills the screen.

const (
	calmWidth = 340
	// toldFor is how long it says whom an answer went to, and freshFor how old
	// that may be.
	toldFor  = 4 * time.Second
	freshFor = time.Minute
	// stillFor is how long it says nothing of the kind after that. Those who got
	// an answer meanwhile are told together.
	stillFor = 30 * time.Second
	// moreFor is how long the number goes before an answer being written when
	// more chats wait than before.
	moreFor = 8 * time.Second
	beatFor = 450 * time.Millisecond
	// calmRest: nothing calls for a look, so a pointer on its way to a menu gets
	// more time than restFor.
	calmRest = 320 * time.Millisecond
)

// news is what the mark says for a moment. All displays have the same.
type news struct {
	told  *ui.Signal[repliedTo]
	more  *ui.Signal[bool]
	known time.Time       // up to here everybody was told or is in heard
	heard map[string]bool // who got an answer since it was last said
	still time.Time       // until then it says nothing of the kind
	soon  bool            // a look is due then
	moreN int             // counts the times that more was set
}

// repliedTo is whom an answer went to: one by name, several by number.
type repliedTo struct {
	name string
	n    int
}

func newNews() news {
	return news{told: ui.NewSignal(repliedTo{}), more: ui.NewSignal(false), heard: map[string]bool{}}
}

// steady: the user wants it there all the time, and on-call was set up.
func (x *Island) steady() bool {
	m := x.m
	switch m.phase.Get() {
	case ready:
		return m.notify().Steady && m.snap.Get().First == ""
	case failed:
		// Of the last state it had. One that never answered says nothing here.
		return m.notify().Steady && m.fault.Get() == desk.Silent
	}
	return x.stage.Get() != away && m.notify().Steady
}

// down: nobody is answered, and not because the user wants that.
func (x *Island) down() bool {
	return x.m.phase.Get() == failed || x.m.phase.Get() == ready && x.m.trouble() != nil
}

func (x *Island) pulse() desk.Pulse {
	if p := x.m.snap.Get().Pulse; p != nil && x.m.phase.Get() == ready {
		return *p
	}
	return desk.Pulse{}
}

// unanswered is how many chats wait for an answer of the user.
func (x *Island) unanswered() int {
	return len(waitsOf(x.m.snap.Get().Waiting, false))
}

// sign is the one thing that the mark says.
func (x *Island) sign() string {
	switch {
	case len(x.matters()) > 0:
		return "count"
	case x.down():
		return "down"
	case x.m.snap.Get().Paused:
		return "paused"
	case x.told.Get().n > 0 && x.talks():
		return "replied"
	case x.more.Get() && x.talks() && x.unanswered() > 0:
		return "chats"
	case len(x.pulse().Writing) > 0:
		return "writing"
	case x.unanswered() > 0:
		return "chats"
	}
	return ""
}

// talks: it may grow by itself, which it does only where the user works.
func (x *Island) talks() bool {
	n := x.set.Get()
	return !n.hush() && !n.Slim && !n.Aside
}

// toldText is whom an answer went to.
func (x *Island) toldText() string {
	if v := x.told.Get(); v.n > 1 {
		return x.m.T.Island.People(v.n)
	}
	return x.told.Get().name
}

// strip: the mark is a line.
func (x *Island) strip() bool {
	n := x.set.Get()
	return n.Slim && !n.notched()
}

// wing is what the mark takes on each side of a notch.
func (x *Island) wing() float32 {
	if x.sign() != "replied" {
		return wing
	}
	return max(textWidth(x.m.T.Island.Replied)+44, textWidth(x.toldText())+24, 58)
}

// textWidth is about how wide small letters are, up to where they are cut.
func textWidth(name string) (w float32) {
	for _, r := range name {
		if r > 0x2e80 {
			w += 12
		} else {
			w += 6.6
		}
	}
	return min(w, nameMost)
}

// nameMost is how much of a name shows.
const nameMost = 100

// calm: the card is the one for when nothing waits, or the user asked for it.
func (x *Island) calm() bool {
	return (len(x.matters()) == 0 || x.today.Get()) && !x.done.Get() && x.trial.Get().ID == ""
}

// replied takes the news of answers that went out.
func (x *Island) replied(list []desk.Went) {
	now, last := time.Now(), x.known
	for _, w := range list {
		if w.At.After(last) && now.Sub(w.At) < freshFor {
			x.heard[string(w.App)+w.Name] = true
		}
		if w.At.After(x.known) {
			x.known = w.At
		}
	}
	x.say(list)
}

func (x *Island) say(list []desk.Went) {
	if len(x.heard) == 0 {
		return
	}
	at := x.time()
	if x.told.Peek().n == 0 && at.Before(x.still) {
		if !x.soon {
			x.soon = true
			x.c.After(x.still.Sub(at), func() { x.soon = false; x.say(ui.Untrack(x.pulse).Replied) })
		}
		return
	}
	now := repliedTo{n: len(x.heard)}
	if now.n == 1 {
		i := slices.IndexFunc(list, func(w desk.Went) bool { return x.heard[string(w.App)+w.Name] })
		if i < 0 {
			clear(x.heard)
			return
		}
		now.name = list[i].Name
	}
	x.told.Set(now)
	x.still = at.Add(toldFor + stillFor)
	x.c.After(toldFor, func() {
		if x.told.Peek() == now {
			x.told.Set(repliedTo{})
			clear(x.heard)
		}
	})
}

// grown shows for a while how many wait.
func (x *Island) grown() {
	x.moreN++
	n := x.moreN
	x.more.Set(true)
	x.c.After(moreFor, func() {
		if x.moreN == n {
			x.more.Set(false)
		}
	})
}

// pulses follows what on-call does.
func (x *Island) pulses() {
	if x.first {
		x.known = time.Now()
		ui.WatchFunc(func() []desk.Went { return x.pulse().Replied }, func(now, _ []desk.Went) { x.replied(now) }, slices.Equal)
		type wait struct {
			known bool
			n     int
		}
		ui.Watch(func() wait { return wait{x.m.phase.Get() == ready, x.unanswered()} }, func(now, was wait) {
			if now.known && was.known && now.n > was.n {
				x.grown()
			}
		})
	}
	// It moves in steps, and only while there is something to see: a smooth
	// movement would draw the window sixty times a second.
	var on bool
	var step func()
	moves := func() bool {
		return !x.c.Preferences().ReduceMotion && x.stage.Get() == mark && x.sign() == "writing"
	}
	step = func() {
		if !ui.Untrack(moves) {
			on = false
			return
		}
		x.beat.Set((x.beat.Peek() + 1) % 3)
		x.c.After(beatFor, step)
	}
	ui.Watch(moves, func(now, _ bool) {
		if now && !on {
			on = true
			step()
		}
	})
}

// line is the color of the mark where that is only a line.
func (x *Island) lineColor() s.Color {
	switch x.sign() {
	case "count":
		return amber
	case "down":
		return red
	case "writing":
		return accent
	}
	return s.RGBA(255, 255, 255, 0.45)
}

// mark is what stays: the fox, and the one thing to know.
func (x *Island) mark() {
	b := ui.ButtonBase().Label(x.says).OnClick(func() { x.show(full) })
	b.Style(s.Position(s.Absolute), s.Insets(0), s.Direction(s.Horizontal), s.Align(s.Center), s.Justify(s.Center), s.Gap(6), comes).TabStop(false).Children(func() {
		type how struct{ notched, strip bool }
		ui.DynamicOn(func() how { return how{x.set.Get().notched(), x.strip()} }, func(is how) {
			switch {
			case is.notched:
				side := func(fn func()) {
					ui.Box().Style(s.Dynamic(func() s.Attr { return s.Width(x.wing()) }), s.Align(s.Center), s.Justify(s.Center), s.NoShrink(true), s.Overflow(s.Clip)).Children(fn)
				}
				ui.Row().Style(s.Width(s.Fill), s.Align(s.Center)).Children(func() {
					side(func() {
						ui.Row().Style(s.Gap(6), s.Align(s.Center)).Children(func() {
							x.fox()
							ui.Show(func() bool { return x.sign() == "replied" }, func() {
								ui.Text(x.m.T.Island.Replied).Style(s.FontSize(12), s.NoWrap(true), s.TextColor(s.Palette.TextMuted), comes)
							})
						})
					})
					ui.Spacer()
					side(x.right)
				})
			case is.strip:
				x.thin()
			case x.c.NativeGlassSupported():
				ui.Row().Style(s.Width(s.Fill), s.Height(s.Fill), s.Radius(markTall/2), s.Align(s.Center), s.Justify(s.Center), s.Gap(6)).
					NativeGlass(ui.NativeGlassSpec{}).Children(x.pill)
			default:
				x.pill()
			}
		})
	})
}

// says is the mark in words.
func (x *Island) says() string {
	t := x.m.T
	if n := len(x.matters()); n > 0 {
		return t.Island.Wait(n)
	}
	title, _ := x.state()
	return title
}

func (x *Island) fox() {
	ui.Image(icons.Fox).Style(s.Width(16), s.Height(16), s.NoShrink(true), s.Dynamic(func() s.Attr {
		if k := x.sign(); k == "paused" || k == "down" {
			return s.Opacity(0.45)
		}
		return s.Opacity(1)
	}))
}

func (x *Island) pill() {
	x.fox()
	ui.Show(func() bool { return x.sign() == "replied" }, func() {
		ui.Text(x.m.T.Island.Replied).Style(s.FontSize(12), s.NoWrap(true), x.ink(glassInk, s.Palette.Text))
	})
	x.right()
}

// thin is the mark as a line. Two halves mean paused, and three dots an answer
// that is being written.
func (x *Island) thin() {
	ui.DynamicOn(x.sign, func(k string) {
		n, w := 1, float32(36)
		switch k {
		case "paused":
			n, w = 2, 14
		case "writing":
			n, w = 3, 9
		}
		ui.Row().Style(s.Gap(4), s.Align(s.Center)).Children(func() {
			for i := range n {
				ui.Box().Style(s.Width(w), s.Height(3), s.Radius(2), s.Dynamic(func() s.Attr {
					c := x.lineColor()
					if k == "writing" && x.beat.Get() != i {
						return s.Of(s.Background(c), s.Opacity(0.35))
					}
					return s.Of(s.Background(c), s.Opacity(1))
				}))
			}
		})
	})
}

// ink is the color of something on the mark, on glass or on black.
func (x *Island) ink(glass, black s.Color) s.Attr {
	return s.Dynamic(func() s.Attr {
		if x.frosted() {
			return s.TextColor(glass)
		}
		return s.TextColor(black)
	})
}

// right is the one thing beside the fox.
func (x *Island) right() {
	ui.DynamicOn(x.sign, func(k string) {
		number := func(n func() int, ink s.Attr) {
			ui.Text(func() string { return itoa(n()) }).Style(s.FontSize(12), s.FontWeight(s.Semibold), digits, ink, comes)
		}
		icon := func(i *ui.SVG, ink s.Attr) {
			ui.Icon(i).Style(s.Width(13), s.Height(13), ink, comes)
		}
		soft := s.RGBA(255, 255, 255, 0.7)
		switch k {
		case "count":
			number(func() int { return len(x.matters()) }, x.ink(s.Palette.Warning, amber))
		case "down":
			icon(icons.Unplug, x.ink(s.Palette.Danger, red))
		case "paused":
			icon(icons.Pause, x.ink(glassInk, soft))
		case "replied":
			ui.Text(x.toldText).Style(s.FontSize(12), s.FontWeight(s.Semibold), oneLine, s.MaxWidth(nameMost+6), x.ink(glassInk, s.Palette.Text), comes)
		case "writing":
			x.dots()
		case "chats":
			number(x.unanswered, x.ink(glassInk, soft))
		}
	})
}

// dots is an answer being written.
func (x *Island) dots() {
	ui.Row().Style(s.Gap(3), s.Align(s.Center), comes).Children(func() {
		for i := range 3 {
			ui.Box().Style(s.Width(4), s.Height(4), s.Radius(2), s.Dynamic(func() s.Attr {
				c, o := accent, float32(0.35)
				if x.frosted() {
					c = glassInk
				}
				if x.beat.Get() == i {
					o = 1
				}
				return s.Of(s.Background(c), s.Opacity(o))
			}))
		}
	})
}

// state is how on-call is, and what it does.
func (x *Island) state() (title, sub string) {
	m, t := x.m, x.m.T
	if m.phase.Get() == failed {
		return t.Failures[desk.Silent].Title, ""
	}
	now := m.mood()
	if w := x.pulse().Writing; len(w) > 0 && !x.down() && !m.snap.Get().Paused && !x.set.Get().hush() {
		if len(w) > 1 {
			return now.title, t.Island.WritingMore(w[0].Name, len(w)-1)
		}
		return now.title, t.Island.Writing(w[0].Name)
	}
	return now.title, now.sub
}

// calmCard is what shows while nothing waits.
func (x *Island) calmCard() {
	m, t := x.m, x.m.T
	open := func(page string) { x.rest(); x.Open(page, "") }
	ui.Row().Style(s.Padding(0, 10, 0, 16), s.Gap(8), s.Align(s.Center), s.Dynamic(func() s.Attr { return s.Height(x.head()) })).Children(func() {
		ui.Image(icons.Fox).Style(s.Width(17), s.Height(17), s.NoShrink(true))
		ui.Spacer()
		iconButton(icons.House, t.OpenApp, func() { open(pageHome) })
	})
	ui.Column().Style(s.Padding(4, 16, 16, 16), s.Gap(12)).Children(func() {
		ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
			ui.Box().Style(s.Width(8), s.Height(8), s.Radius(4), s.NoShrink(true), s.Background(func() s.Color {
				if m.phase.Get() == failed {
					return red
				}
				return m.mood().tone.ink
			}))
			ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
				ui.Text(func() string { a, _ := x.state(); return a }).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.LineHeight(1.4), oneLine)
				ui.Show(func() bool { _, b := x.state(); return b != "" }, func() {
					ui.Text(func() string { _, b := x.state(); return b }).Style(small, s.LineHeight(1.4), s.MaxLines(2))
				})
			})
		})
		ui.Show(func() bool { return m.phase.Get() == ready && m.snap.Get().Pulse != nil }, func() {
			ui.Row().Style(s.Gap(8)).Children(func() {
				x.fact(func() int { return x.pulse().Today }, t.Island.Today, nil)
				x.fact(x.unanswered, t.Island.Chats, func() { open(pageHome) })
				x.fact(func() int { return x.pulse().Busy }, t.Island.Sessions, func() { open(pageSessions) })
			})
		})
		// They have cards of their own here, unless the user wants notifications.
		ui.Show(func() bool { return m.phase.Get() == ready && x.toDecide() > 0 }, func() {
			ui.ButtonBase().Label(func() string { return t.Island.Decide(x.toDecide()) }).OnClick(func() {
				if len(x.now()) > 0 {
					x.today.Set(false)
					return
				}
				open(pageHome)
			}).
				Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Padding(8, 12), s.Radius(10), s.Background(amberTint), s.Hover(s.Opacity(0.85))).Children(func() {
				ui.Text(func() string { return t.Island.Decide(x.toDecide()) }).Style(small, s.TextColor(amber), s.Grow(1))
				ui.Icon(icons.ChevronRight).Style(s.Width(14), s.Height(14), s.TextColor(amber))
			})
		})
		buttons(func() {
			ui.DynamicOn(func() string {
				switch {
				case m.phase.Get() == failed:
					return "failed"
				case x.down():
					return "down"
				case m.snap.Get().Paused:
					return "paused"
				}
				return ""
			}, func(k string) {
				switch k {
				case "failed":
					big(t.OpenApp, primary, func() { open(pageHome) })
				case "down":
					big(t.Island.Go, primary, func() { open(pageHome) })
				case "paused":
					big(t.ResumeAll, primary, func() { x.act(desk.Action{Do: desk.Resume}, func() {}) }).Disabled(x.stuck)
				default:
					big(t.PauseAll, plain, func() { x.act(desk.Action{Do: desk.Pause}, func() {}) }).Disabled(x.stuck)
				}
			})
		})
		ui.Show(func() bool { return x.wrong.Get() != "" }, func() { ui.Text(x.wrong).Style(small, s.TextColor(red)) })
	})
}

// toDecide is how much waits for the user's word: what has a card here, or else
// what the Overview counts.
func (x *Island) toDecide() int {
	if n := len(x.matters()); n > 0 {
		return n
	}
	return x.m.waiting()
}

// fact is a number and what it is of.
func (x *Island) fact(n func() int, of string, visit func()) {
	b := ui.ButtonBase().Label(func() string { return itoa(n()) + " " + of })
	b.Style(s.Direction(s.Vertical), s.Align(s.Start), s.Grow(1), s.Basis(0), s.MinWidth(0), s.Padding(9, 12), s.Radius(12), s.Background(islandInset)).Children(func() {
		ui.Text(func() string { return itoa(n()) }).Style(s.FontSize(18), s.FontWeight(s.Semibold), s.LineHeight(1.3), digits)
		ui.Text(of).Style(s.FontSize(11), s.LineHeight(1.4), s.TextColor(s.Palette.TextMuted), oneLine)
	})
	if visit == nil {
		b.TabStop(false)
		return
	}
	b.OnClick(visit).Style(s.Hover(s.Background(islandButton)))
}
