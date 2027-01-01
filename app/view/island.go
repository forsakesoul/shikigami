package view

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// The island is at the top of the screen. Around a notch it hangs from the edge,
// and a card covers the middle of the menu bar for as long as it is open.
// Anywhere else it floats a little below the bar. It holds what cannot go on
// without the user: a small mark for as long as something waits, and a card for
// what is new, which can be answered right there. It never takes the keyboard.

// IslandWidth and IslandHeight are the window it moves in. What it does not
// fill lets the mouse through.
const (
	IslandWidth  = 640
	IslandHeight = 640

	cardWidth = 580
	flare     = 10 // how far it widens where it meets the edge
	wing      = 38 // what the mark takes on each side of a notch
	floatGap  = 5  // what stays free above it where it floats
	markTall  = 22 // the height of the mark where it floats
)

const (
	peekFor  = 8 * time.Second
	leaveFor = 900 * time.Millisecond
	sureFor  = 6 * time.Second
	doneFor  = 1400 * time.Millisecond
	// goneFor is as long as the service waits before it says so, see
	// oncall-notices.ts.
	goneFor = 2 * time.Minute
	// restFor keeps a pointer on its way elsewhere from opening it.
	restFor = 140 * time.Millisecond
)

// again is when a card that nobody answered comes back, counted from when it
// last showed. After that only the mark stays.
var again = []time.Duration{10 * time.Minute, time.Hour}

type stage int

const (
	away stage = iota
	mark
	peek // the newest, by itself
	full // all of it, as the user looks
)

// Setting is how things are on the screen that the island is on.
type Setting struct {
	// Hidden: the screen is locked. Nothing shows.
	Hidden bool
	// Aside: the user works on another display. Only the mark shows by itself.
	Aside bool
	// Film: a film or a talk fills the screen. Shared: others see it. Nothing
	// shows then, or with Notch the mark alone.
	Film, Shared bool
	// Idle: nobody is there to see a card. It waits until they are back.
	Idle bool
	// Slim: a window fills the screen, so the mark is no more than a line.
	Slim bool
	// Notch is the width and the height of the cut in the screen, if it has one.
	Notch [2]float32
	// Bar is the height of the menu bar, 0 where none shows.
	Bar float32
	// Side is where it is along the top edge. At a side it has no notch.
	Side Side
}

func (n Setting) notched() bool { return n.Notch[0] > 0 }

func (n Setting) hush() bool { return n.Film || n.Shared }

// matter is one thing that waits.
type matter struct {
	key     string
	ask     desk.Ask
	halted  desk.Halted
	awaits  bool // halted ended its turn by itself, and needs the user
	stopped bool
}

// memory is what the islands of all displays know together, so that nothing
// comes up twice.
type memory struct {
	stopped *ui.Signal[bool] // for so long that it is not only a restart
	since   time.Time        // the service is gone
	seen    map[string]bool
	forced  map[string]bool
	last    time.Time
	times   int
	began   time.Time

	news
}

// Island is what the window of the island shows. Each display has one: all have
// the mark, and a card comes up by itself where the user works.
type Island struct {
	*memory
	m *Model
	c *ui.Context

	// Where puts the window on its display and tells how things are there.
	Where func() Setting
	// Region is told what of the window takes the mouse.
	Region func(parts []ui.Rect)
	// Open shows a page in the app's window, and there perhaps a request.
	Open func(page, ask string)

	set   *ui.Signal[Setting]
	stage *ui.Signal[stage]
	at    *ui.Signal[string] // the key of the matter that shows
	tall  *ui.Signal[float32]
	sure  *ui.Signal[*desk.Question]
	busy  *ui.Signal[bool]
	wrong *ui.Signal[string]
	trial *ui.Signal[desk.Notice]
	done  *ui.Signal[bool]

	// beat moves the dots while an answer is written.
	beat *ui.Signal[int]
	// today: the user looks at the numbers of the day although something waits.
	today *ui.Signal[bool]

	over  bool
	first bool // the one that keeps the news for all
	end   func()
}

func NewIsland(m *Model) *Island {
	return newIsland(m, &memory{began: time.Now(), news: newNews(), stopped: ui.NewSignal(false), seen: map[string]bool{}, forced: map[string]bool{}})
}

// Another is the island of one more display.
func (x *Island) Another() *Island {
	y := newIsland(x.m, x.memory)
	y.first = false
	return y
}

func newIsland(m *Model, all *memory) *Island {
	return &Island{
		memory: all, m: m, Where: func() Setting { return Setting{} }, Region: func([]ui.Rect) {}, Open: func(string, string) {},
		set: ui.NewSignal(Setting{}), stage: ui.NewSignal(away), at: ui.NewSignal(""), tall: ui.NewSignal[float32](0),
		sure: ui.NewSignal[*desk.Question](nil), busy: ui.NewSignal(false), wrong: ui.NewSignal(""),
		trial: ui.NewSignal(desk.Notice{}), done: ui.NewSignal(false),
		beat: ui.NewSignal(0), today: ui.NewSignal(false), first: true,
	}
}

// waits tells whether a request needs the user now. Also what was left undone
// under a free hand does, unlike on the Overview: that cannot be undone, and
// nobody else will decide it.
func waits(a desk.Ask) bool { return !a.Calm && a.WaitsFor == "" && a.Later.IsZero() }

// matters is what waits: what stands still first, then the requests.
func (x *Island) matters() (out []matter) {
	m := x.m
	n := m.notify()
	if m.phase.Get() != ready {
		return nil
	}
	if x.stopped.Get() && n.Fault == desk.OnIsland {
		out = append(out, matter{key: "stopped", stopped: true})
	}
	if n.Decide != desk.OnIsland {
		return out
	}
	for _, b := range m.snap.Get().Blocked {
		out = append(out, matter{key: "halted:" + b.ID + b.Text, halted: b})
	}
	for _, a := range m.snap.Get().Asks {
		if !waits(a) {
			continue
		}
		out = append(out, matter{key: "ask:" + a.ID, ask: a})
	}
	for _, b := range m.snap.Get().Awaits {
		out = append(out, matter{key: "awaits:" + b.ID + b.Text, halted: b, awaits: true})
	}
	return out
}

func (x *Island) now() []matter { return ui.Untrack(x.matters) }

// current is the matter that shows.
func (x *Island) current() matter {
	l := x.matters()
	if len(l) == 0 {
		return matter{}
	}
	if i := slices.IndexFunc(l, func(y matter) bool { return y.key == x.at.Get() }); i >= 0 {
		return l[i]
	}
	return l[0]
}

// place looks how things are on the screen.
func (x *Island) place() {
	now := x.Where()
	if x.set.Peek() == now {
		return
	}
	x.set.Set(now)
	if now.Hidden || now.hush() {
		x.over = false
		x.rest()
	}
}

// Moved looks again where it belongs, after that was changed.
func (x *Island) Moved() {
	if x.c != nil {
		x.place()
		x.look()
	}
}

// Film tells whether a card could not come up because of a film or a talk.
func (x *Island) Film() bool { return x.set.Peek().Film && !x.set.Peek().Aside }

// Can tells whether a card may come up now, but for the quiet hours.
func (x *Island) Can() bool {
	n := x.set.Peek()
	return x.c != nil && !n.Hidden && !n.hush()
}

// Tell takes a notification of the service, whose word on what may be heard at
// this hour counts. It returns false for one that is not for the island.
func (x *Island) Tell(n desk.Notice) bool {
	if n.Island && x.c != nil {
		x.place()
	}
	if !n.Island || !x.Can() || x.set.Peek().Aside {
		if n.ID == "stopped" {
			x.stopped.Set(true) // the mark is there once the island is
		}
		return false
	}
	switch {
	case n.ID == "stopped":
		x.stopped.Set(true)
		x.forced[n.ID] = true
	case strings.HasPrefix(n.ID, "ask:"):
		x.forced[n.ID] = n.Sound
		if x.stage.Peek() == mark {
			delete(x.seen, n.ID) // told later than it was there: it comes up again
		}
	case n.ID == "asks":
		// Each of them has come up by itself, or does now.
		for _, y := range x.now() {
			if n.Sound && !x.seen[y.key] {
				x.forced[y.key] = true
			}
		}
	default: // to try it out
		x.trial.Set(n)
		x.show(peek)
		return true
	}
	x.look()
	return true
}

// Take is told what is over.
func (x *Island) Take(ids []string) {
	if slices.Contains(ids, "stopped") {
		x.stopped.Set(false)
		x.look()
	}
}

func (x *Island) quiet() bool {
	n := ui.Untrack(x.m.notify)
	h := x.time().Hour()
	switch {
	case n.From == n.To:
		return false
	case n.From > n.To:
		return h >= n.From || h < n.To
	}
	return h >= n.From && h < n.To
}

func (x *Island) time() time.Time {
	if x.c != nil {
		return x.c.Now()
	}
	return time.Now()
}

// look brings up what is new, if this is the time for it, and the mark for the
// rest.
func (x *Island) look() {
	if x.c == nil {
		return
	}
	list := x.now()
	if len(list) > 0 || ui.Untrack(x.steady) {
		x.place()
	}
	here := map[string]bool{}
	var fresh []string
	for _, y := range list {
		here[y.key] = true
		if y.awaits && y.halted.At.Before(x.began) {
			x.seen[y.key] = true // it came up before the app was started anew
		}
		if !x.seen[y.key] {
			fresh = append(fresh, y.key)
		}
	}
	for _, kept := range []map[string]bool{x.seen, x.forced} {
		for k := range kept {
			if strings.HasPrefix(k, "awaits:") {
				continue // the same words are news once, also when it worked in between
			}
			// A notification may come before the request that it is about.
			if !here[k] && (x.seen[k] || !strings.HasPrefix(k, "ask:")) {
				delete(kept, k)
			}
		}
	}
	if !x.Can() {
		x.settle()
		return
	}
	if len(list) == 0 {
		if x.stage.Peek() >= peek && x.done.Peek() {
			x.after(doneFor, x.rest)
			return
		}
		x.settle()
		return
	}
	x.done.Set(false)
	loud := slices.IndexFunc(fresh, func(k string) bool { return x.forced[k] })
	if len(fresh) > 0 && !x.set.Peek().Aside && !x.set.Peek().Idle && (loud >= 0 || !x.quiet()) {
		for _, k := range fresh {
			x.seen[k] = true
			delete(x.forced, k)
		}
		x.times = 0
		if x.stage.Peek() < peek {
			x.at.Set(fresh[max(loud, 0)])
			x.show(peek)
			return
		}
	}
	x.settle()
}

// settle goes to the mark or away, unless a card is up.
func (x *Island) settle() {
	if x.stage.Peek() >= peek && x.Can() && (len(x.now()) > 0 || x.trial.Peek().ID != "" || x.stage.Peek() == full && ui.Untrack(x.steady)) {
		return
	}
	x.rest()
}

// rest leaves the mark for what waits, or nothing.
func (x *Island) rest() {
	x.stopTimer()
	if x.stage.Peek() >= peek {
		x.last = x.time()
	}
	x.sure.Set(nil)
	x.wrong.Set("")
	x.trial.Set(desk.Notice{})
	x.done.Set(false)
	x.today.Set(false)
	n := x.set.Peek()
	if n.Hidden || n.hush() && !n.notched() || len(x.now()) == 0 && (n.Film || !ui.Untrack(x.steady)) {
		x.stage.Set(away)
		return
	}
	x.stage.Set(mark)
}

func (x *Island) show(to stage) {
	x.stage.Set(to)
	x.last = x.time()
	if !x.over {
		x.after(peekFor, x.rest)
	}
}

func (x *Island) stopTimer() {
	if x.end != nil {
		x.end()
		x.end = nil
	}
}

func (x *Island) after(d time.Duration, fn func()) {
	x.stopTimer()
	x.end = x.c.After(d, func() { x.end = nil; fn() })
}

func (x *Island) hover(in bool) {
	x.over = in
	switch {
	case in && x.stage.Peek() == mark:
		d := restFor
		if len(x.now()) == 0 {
			d = calmRest
		}
		x.after(d, func() {
			if x.over && x.Can() {
				x.times = max(x.times, 1) // they know of it
				x.show(full)
			}
		})
	case in && x.done.Peek():
	case in:
		x.stopTimer()
	case x.stage.Peek() >= peek && !x.done.Peek():
		d := leaveFor
		if x.sure.Peek() != nil {
			d = sureFor
		}
		x.after(d, x.rest)
	case x.stage.Peek() == mark:
		x.stopTimer()
	}
}

// watch notices that the service is gone, also if this app was not there to be
// told. Tell and Take are the faster way.
func (x *Island) watch() {
	switch m := x.m; {
	case m.phase.Peek() != ready || m.snap.Peek().Fault != desk.Stopped:
		x.since = time.Time{}
		x.stopped.Set(false)
	case x.since.IsZero():
		x.since = x.time()
	case x.time().Sub(x.since) >= goneFor:
		x.stopped.Set(true)
	}
}

// remind brings the card back when nobody has answered for long.
func (x *Island) remind() {
	if x.stage.Peek() != mark || !x.Can() || x.set.Peek().Aside || x.set.Peek().Idle || x.quiet() || x.times >= len(again) {
		return
	}
	if !slices.ContainsFunc(x.now(), func(y matter) bool { return !y.awaits }) {
		return // what a session said is told once
	}
	if x.time().Sub(x.last) >= again[x.times] {
		x.times++
		x.at.Set("")
		x.show(peek)
	}
}

// act asks the service for something about the matter that shows.
func (x *Island) act(a desk.Action, then func()) {
	if x.busy.Peek() || !x.Can() {
		return
	}
	x.busy.Set(true)
	x.wrong.Set("")
	go func() {
		q, err := x.m.svc.Do(context.Background(), a)
		x.m.post(func() {
			x.busy.Set(false)
			switch {
			case err != nil:
				x.fail(err)
			case q != nil:
				x.sure.Set(q)
			default:
				then()
			}
		})
	}()
}

// agree is the second yes, to the whole text.
func (x *Island) agree(q *desk.Question) {
	if x.busy.Peek() || !x.Can() {
		return
	}
	x.busy.Set(true)
	go func() {
		err := x.m.svc.Confirm(context.Background(), q.ID)
		x.m.post(func() {
			x.busy.Set(false)
			x.sure.Set(nil)
			if err != nil {
				x.fail(err)
				return
			}
			x.next(q.Action.ID)
		})
	}()
}

func (x *Island) fail(err error) {
	var at *desk.Elsewhere
	if errors.As(err, &at) {
		x.wrong.Set(x.m.T.Elsewhere(at.App, at.TTY))
		return
	}
	x.wrong.Set(x.m.explained(err))
}

// next goes on to the one after an answered request.
func (x *Island) next(id string) {
	l := x.now()
	i := slices.IndexFunc(l, func(y matter) bool { return y.key == "ask:"+id })
	if len(l) < 2 {
		x.done.Set(true)
		x.after(doneFor, x.rest)
		return
	}
	if i >= 0 {
		x.at.Set(l[(i+1)%len(l)].key)
	}
	x.stage.Set(full)
	if !x.over {
		x.after(peekFor, x.rest)
	}
}

// size is what the island takes at a stage.
func (x *Island) size() (w, h float32) {
	n := x.set.Get()
	switch st := x.stage.Get(); {
	case st == away && n.notched():
		return n.Notch[0], 0
	case st == away:
		return 40, 0
	case st == mark && n.notched():
		return n.Notch[0] + 2*x.wing(), n.Notch[1]
	case st == mark && x.strip():
		return 56, 5
	case st == mark && x.sign() == "replied":
		return textWidth(x.m.T.Island.Replied) + textWidth(x.toldText()) + 56, markTall
	case st == mark && x.sign() == "":
		return 34, markTall // the fox alone
	case st == mark:
		return 60, markTall
	}
	return x.wide(), max(x.tall.Get(), x.head())
}

// wide is the width of the card: small while nothing waits.
func (x *Island) wide() float32 {
	if x.calm() {
		return calmWidth
	}
	return cardWidth
}

// head is the height of a card's first line, which is beside the notch. One that
// floats has a corner above that line.
func (x *Island) head() float32 {
	if x.floats() {
		return 42
	}
	return max(x.set.Get().Notch[1], 36)
}

// left is where in the window it begins. At a side of the screen it grows away
// from that.
func (x *Island) left(w float32) float32 {
	switch x.set.Get().Side {
	case Left:
		return inset
	case Right:
		return IslandWidth - inset - w
	}
	return (IslandWidth - w) / 2
}

// floats: it touches neither the edge nor the menu bar. Only what is around a
// notch hangs from the edge, and the line over a window that fills the screen.
func (x *Island) floats() bool {
	n := x.set.Get()
	return !n.notched() && (!n.Slim || x.stage.Get() >= peek)
}

// drop is how far below the edge it begins.
func (x *Island) drop() float32 {
	if x.floats() {
		return x.set.Get().Bar + floatGap
	}
	return 0
}

// frosted: the mark is a drop of the system's glass, for only a notch is black.
// The menu bar's own color cannot be had without the right to record the screen.
func (x *Island) frosted() bool {
	n := x.set.Get()
	return x.stage.Get() == mark && !n.notched() && !x.strip() && x.c.NativeGlassSupported()
}

// parts is where the mouse meets it.
func (x *Island) parts() []ui.Rect {
	w, h := x.size()
	if h == 0 {
		return nil
	}
	return []ui.Rect{{X: x.left(w), Y: x.drop(), W: w, H: h}}
}

// View is the window.
func (x *Island) View() {
	x.c = ui.Current()
	// The cards are always dark; only the glass of the mark follows the system.
	_, dark := themes()
	day := *dark
	day.Warning, day.Danger = s.Hex("#8a4b00"), s.Hex("#b3261e")
	day.Success, dark.Success = s.Hex("#1c1f26"), s.Hex("#ffffff") // see glassInk
	x.c.SetThemes(&day, dark)
	x.c.Root().Style(s.Background(s.Transparent))
	ui.DynamicOn(x.m.spoken.Get, func(string) { x.body() })
	ui.WatchFunc(x.matters, func(_, _ []matter) { x.look() }, nil)
	ui.Watch(x.steady, func(_, _ bool) { x.look() })
	x.pulses()
	// What is on the screen tells nobody when it changes. It only matters
	// while something waits.
	var tick func()
	tick = func() {
		x.watch()
		if x.stage.Peek() != away || len(x.now()) > 0 || ui.Untrack(x.steady) {
			x.look()
			x.remind()
		}
		x.c.After(2*time.Second, tick)
	}
	x.c.After(2*time.Second, tick)
}

var (
	islandInk  = s.Hex("#000000")
	islandEdge = s.RGBA(255, 255, 255, 0.09)

	islandInset      = s.Hex("#17181b")
	islandButton     = s.Hex("#26282d")
	islandButtonOver = s.Hex("#33363c")

	islandFade = ui.Animate(&ui.Transition{Opacity: true, Pose: true, Animation: ui.Animation{Duration: 180 * time.Millisecond}})
	comes      = s.Of(islandFade, s.Enter(s.Opacity(0), s.Y(-6)), s.Exit(s.Opacity(0)))
)

// glassInk is for text on the mark's glass. No card uses this color of the theme.
var glassInk = s.Palette.Success

// floating is the shape of an island that touches nothing: round at each corner.
func floating(r ui.Rect) (p ui.Path) {
	const k = 0.45
	l, t, right, b := r.X+flare, r.Y, r.X+r.W-flare, r.Y+r.H
	round := max(0, min(26, r.H/2, (right-l)/2))
	p.MoveTo(l+round, t).LineTo(right-round, t).CubeTo(right-round*k, t, right, t+round*k, right, t+round)
	p.LineTo(right, b-round).CubeTo(right, b-round*k, right-round*k, b, right-round, b)
	p.LineTo(l+round, b).CubeTo(l+round*k, b, l, b-round*k, l, b-round)
	p.LineTo(l, t+round).CubeTo(l, t+round*k, l+round*k, t, l+round, t)
	p.Close()
	return p
}

// outline is the shape of one that hangs from the edge: it widens into that, and
// is round below.
func outline(r ui.Rect) (p ui.Path) {
	const k = 0.45 // of a quarter circle, from its corner
	l, t, right, b := r.X+flare, r.Y, r.X+r.W-flare, r.Y+r.H
	f, round := min(flare, r.H/2), min(26, max(10, r.H/3), r.H/2, (right-l)/2)
	p.MoveTo(l-f, t).CubeTo(l-f*k, t, l, t+f*k, l, t+f)
	p.LineTo(l, b-round).CubeTo(l, b-round*k, l+round*k, b, l+round, b)
	p.LineTo(right-round, b).CubeTo(right-round*k, b, right, b-round*k, right, b-round)
	p.LineTo(right, t+f).CubeTo(right, t+f*k, right+f*k, t, right+f, t)
	return p
}

func (x *Island) body() {
	grow := ui.SpringOptions{Duration: 420 * time.Millisecond, Bounce: 0.12}
	w := ui.Spring(func() float32 { w, _ := x.size(); return w }, grow)
	h := ui.Spring(func() float32 { _, h := x.size(); return h }, grow)
	y := ui.Spring(x.drop, grow)
	ui.WatchFunc(x.parts, func(l, _ []ui.Rect) { x.Region(l) }, slices.Equal)
	ui.Column().Style(s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Start)).Children(func() {
		ui.Box().Style(s.Position(s.Relative), s.NoShrink(true), s.Dynamic(func() s.Attr {
			w := max(0, w.Get())
			return s.Of(s.Width(w+2*flare), s.Height(max(0, y.Get()+h.Get())), s.Margin(0, 0, 0, x.left(w)-flare))
		})).Draw(func(p *ui.Painter, r ui.Rect) {
			top := y.Get()
			r.Y, r.H = r.Y+top, r.H-top
			if r.H < 0.5 {
				return
			}
			if to, _ := x.size(); x.frosted() && r.W-2*flare < to+20 { // not before the card has shrunk
				return
			}
			if x.stage.Get() >= peek {
				p.Shadow(ui.Rect{X: r.X + flare, Y: r.Y, W: r.W - 2*flare, H: r.H}, min(26, r.H/2), 0, 6, 18, 0, s.RGBA(0, 0, 0, 0.4))
			}
			shape := outline
			if x.floats() {
				shape = floating
			}
			o := shape(r)
			p.StrokePath(&o, 2, islandEdge)
			o.Close()
			p.FillPath(&o, islandInk)
		}).OnHover(x.hover).Children(func() {
			ui.Box().Style(s.Position(s.Absolute), s.Left(flare), s.Right(flare), s.Bottom(0), s.Overflow(s.Clip), s.Dynamic(func() s.Attr { return s.Top(y.Get()) })).Children(func() {
				ui.Show(func() bool { return x.stage.Get() == mark }, x.mark)
				ui.Show(func() bool { return x.stage.Get() >= peek }, func() {
					var in ui.Element
					// It stays in its place while the island grows to one side or both.
					ui.Column().Ref(&in).Style(s.Position(s.Absolute), s.Top(0), s.Dynamic(func() s.Attr {
						w, from := x.wide(), map[Side]float32{Left: 0, Middle: 0.5, Right: 1}[x.set.Get().Side]
						return s.Of(s.Width(w), s.Left(s.Percent(100*from)), s.Margin(0, 0, 0, -w*from))
					}), comes).Children(x.card)
					size := in.Size()
					ui.Watch(func() float32 { return size.Get().Height }, func(v, _ float32) {
						if v > 0 {
							x.tall.Set(v)
						}
					})
				})
			})
		})
	})
}

func (x *Island) card() {
	t := x.m.T
	ui.Show(func() bool { return x.done.Get() }, func() {
		x.above()
		ui.Row().Style(s.Padding(6, 20, 18, 20), s.Gap(10), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
			ui.Icon(icons.CircleCheck).Style(s.Width(18), s.Height(18), s.TextColor(green))
			ui.Text(t.Island.Done).Style(strong)
		})
	}, func() {
		ui.DynamicOn(x.trial.Get, func(n desk.Notice) {
			if n.ID != "" {
				x.above()
				ui.Row().Style(s.Padding(6, 20, 18, 20), s.Gap(14), s.Align(s.Center)).Children(func() {
					ui.Image(icons.Fox).Style(s.Width(32), s.Height(32), s.NoShrink(true))
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						ui.Text(n.Title).Style(strong)
						ui.Text(n.Text).Style(small)
					})
				})
				return
			}
			ui.DynamicOn(func() bool { return !x.calm() }, func(some bool) {
				if some {
					x.waiting()
					return
				}
				x.calmCard()
			})
		})
	})
}

// above keeps the line beside the notch free. Without one it is as much as is
// free below.
func (x *Island) above() {
	ui.Box().Style(s.Dynamic(func() s.Attr {
		if x.floats() {
			return s.Height(12)
		}
		return s.Height(x.head() - 14)
	}))
}

// header is the line beside the notch.
func (x *Island) header() {
	t := x.m.T
	ui.Row().Style(s.Padding(0, 14, 0, 20), s.Gap(8), s.Align(s.Center), s.Dynamic(func() s.Attr { return s.Height(x.head()) })).Children(func() {
		ui.Image(icons.Fox).Style(s.Width(17), s.Height(17), s.NoShrink(true))
		ui.Text(func() string { return t.Island.Wait(len(x.matters())) }).Style(small, s.FontWeight(s.Medium), s.NoWrap(true))
		ui.Spacer()
		iconButton(icons.House, t.OpenApp, func() { x.rest(); x.Open(pageHome, "") })
	})
}

func (x *Island) waiting() {
	x.header()
	ui.Column().Style(s.Padding(6, 20, 18, 20), s.Gap(12)).Children(func() {
		ui.DynamicOn(func() string { return x.current().key }, func(string) {
			y := ui.Untrack(x.current)
			ui.Column().Style(s.Gap(12), islandFade, s.Enter(s.Opacity(0))).Children(func() {
				switch {
				case y.stopped:
					x.stoppedCard()
				case y.halted.ID != "":
					x.haltedCard(y.halted, y.awaits)
				case y.ask.ID != "":
					x.askCard(y.ask)
				}
				ui.Show(func() bool { return x.wrong.Get() != "" }, func() {
					ui.Text(x.wrong).Style(small, s.TextColor(red))
				})
			})
		})
		ui.Show(func() bool { return len(x.matters()) > 1 && x.sure.Get() == nil }, x.others)
		ui.Show(func() bool { return x.stage.Get() == full && x.sure.Get() == nil && x.m.snap.Get().Pulse != nil }, func() {
			ui.Row().Style(s.Justify(s.Center), s.Margin(-4, 0, -8, 0)).Children(func() {
				button(x.m.T.Island.SeeToday, nil, bare, func() { x.today.Set(true) })
			})
		})
	})
}

const othersShown = 3

// others is what else waits: a line for each once the user looks, and only
// their number while the card came up by itself.
func (x *Island) others() {
	t := x.m.T
	rest := func() []matter {
		now := x.current().key
		return slices.DeleteFunc(x.matters(), func(y matter) bool { return y.key == now })
	}
	ui.Column().Style(s.Margin(0, -8, -8, -8)).Children(func() {
		ui.Show(func() bool { return x.stage.Get() == full }, func() {
			ui.For(func() []matter { l := rest(); return l[:min(len(l), othersShown)] }, func(y matter) string { return y.key }, func(y matter) {
				from, about, at := y.ask.From, y.ask.Text, y.ask.At
				if y.halted.ID != "" {
					from, about, at = y.halted.Name, y.halted.Text, y.halted.At
				} else if y.stopped {
					from, about = t.FaultTitle, t.FaultBody[desk.Stopped]
				}
				first, _, _ := strings.Cut(about, "\n")
				ui.ButtonBase().Label(from+" "+first).OnClick(func() { x.wrong.Set(""); x.at.Set(y.key) }).
					Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Gap(8), s.Padding(6, 8), s.Radius(8), s.Hover(s.Background(quiet))).Children(func() {
					ui.Box().Style(s.Width(6), s.Height(6), s.Radius(3), s.Margin(0, 5, 0, 12), s.Background(amber), s.NoShrink(true))
					ui.Text(from).Style(strong, s.NoShrink(true), s.MaxWidth(190), oneLine)
					ui.Text(first).Style(small, oneLine, s.Grow(1), s.MinWidth(0))
					if !at.IsZero() {
						chip(x.m.ago(at))
					}
				})
			})
		})
		more := func() int {
			n := len(rest())
			if x.stage.Get() == full {
				n -= othersShown
			}
			return n
		}
		ui.Show(func() bool { return more() > 0 }, func() {
			ui.ButtonBase().Label(func() string { return t.Island.Others(more()) }).OnClick(func() {
				if x.stage.Peek() == full {
					x.rest()
					x.Open(pageHome, "")
					return
				}
				x.show(full)
			}).Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Padding(6, 8), s.Radius(8), s.Hover(s.Background(quiet))).Children(func() {
				ui.Text(func() string { return t.Island.Others(more()) }).Style(small, s.Grow(1))
				ui.Icon(icons.ChevronRight).Style(s.Width(14), s.Height(14), s.TextColor(s.Palette.TextMuted))
			})
		})
	})
}

// chip is a small fact at the end of a line.
func chip(text func() string) {
	ui.Row().Style(s.Height(20), s.Padding(0, 7), s.Radius(6), s.Align(s.Center), s.NoShrink(true), s.Background(islandInset)).Children(func() {
		ui.Text(text).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(s.Palette.TextMuted), s.NoWrap(true))
	})
}

// top says who wants what, with the way there at its end.
func (x *Island) top(icon *ui.SVG, k tone, who, what string, at time.Time, visit func()) {
	ui.Row().Style(s.Gap(12), s.Align(s.Center)).Children(func() {
		glyph(icon, k, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(who).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.LineHeight(1.4), oneLine)
			ui.Text(what).Style(small, s.LineHeight(1.4), oneLine)
		})
		if !at.IsZero() {
			chip(x.m.ago(at))
		}
		if visit != nil {
			there := x.m.T.Island.Go
			ui.ButtonBase().Label(there).OnClick(visit).Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Gap(3), s.Height(20), s.Padding(0, 7), s.Radius(6),
				s.NoShrink(true), s.Background(accentTint), s.TextColor(accent), s.Hover(s.Opacity(0.8))).Children(func() {
				ui.Text(there).Style(s.FontSize(11), s.FontWeight(s.Medium), s.NoWrap(true))
				ui.Icon(icons.ChevronRight).Style(s.Width(11), s.Height(11))
			})
		}
	})
}

// said holds the session's own words.
func said(fn func()) {
	ui.Column().Style(s.Padding(11, 14), s.Radius(12), s.Background(islandInset)).Children(fn)
}

func buttons(fn func()) {
	ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(fn)
}

// big is one of the buttons that share the width of a card.
func big[V ui.StringValue](label V, k look, do func()) ui.Element {
	b := button(label, nil, k, do)
	b.Style(s.Grow(1), s.Basis(0), s.Height(34), s.Radius(10))
	if k == plain {
		b.Style(s.BorderWidth(0), s.Background(islandButton), s.Hover(s.Background(islandButtonOver)))
	}
	return b
}

func (x *Island) stoppedCard() {
	t := x.m.T
	x.top(icons.Unplug, toneBad, t.FaultTitle, t.FaultBody[desk.Stopped], time.Time{}, nil)
	buttons(func() {
		big(t.Island.Go, plain, func() { x.rest(); x.Open(pageHome, "") })
		big(t.FaultFix[desk.Stopped], primary, func() { x.act(desk.Action{Do: desk.Retry}, x.rest) }).Disabled(x.stuck)
	})
}

func (x *Island) haltedCard(b desk.Halted, awaits bool) {
	t := x.m.T
	icon, what, lines, there := icons.Hand, t.Island.Halted, 6, t.Island.Go
	if awaits {
		icon, what, lines, there = icons.SquareTerminal, t.Island.Awaits, 2, t.GoTo
	}
	x.top(icon, toneWait, b.Name, what, b.At, nil)
	said(func() { ui.Text(b.Text).Style(normal, s.MaxLines(lines)) })
	buttons(func() {
		if awaits {
			big(t.Board.Seen, plain, func() { x.act(desk.Action{Do: desk.SeenWait, ID: b.ID}, x.rest) }).Disabled(x.stuck)
		}
		// Only their own word in that tab lets it go on.
		big(there, primary, func() { x.act(desk.Action{Do: desk.Open, ID: b.ID, Name: b.Name}, x.rest) })
	})
}

// stuck: nothing can be answered now.
func (x *Island) stuck() bool { return x.busy.Get() || x.m.locked.Get() }

func (x *Island) askCard(a desk.Ask) {
	if a.Question != "" {
		x.chooseCard(a)
		return
	}
	t := x.m.T
	icon, what := icons.SquareTerminal, t.Island.Act
	if a.To != "" {
		icon, what = icons.Send, t.Island.Send(a.To)
	}
	x.top(icon, toneWait, a.From, what, a.At, func() {
		if a.CanOpen {
			x.act(desk.Action{Do: desk.OpenSession, ID: a.ID}, x.rest)
			return
		}
		x.rest()
		x.Open(pageHome, a.ID)
	})
	ui.DynamicOn(func() *desk.Question {
		if q := x.sure.Get(); q != nil && q.Action.ID == a.ID {
			return q
		}
		return nil
	}, func(q *desk.Question) {
		if q != nil {
			x.whole(a, q)
			return
		}
		var text ui.Element
		said(func() { ui.Text(withoutFinal(a)).Ref(&text).Style(normal, s.MaxLines(5)) })
		cut := text.Truncated()
		x.final(a)
		buttons(func() {
			if a.CanLater {
				iconButton(icons.Clock, t.AskTomorrow, func() { x.act(desk.Action{Do: desk.Later, ID: a.ID}, func() { x.next(a.ID) }) }).
					Style(s.Width(40), s.Height(34), s.Radius(10), s.Background(islandButton), s.Hover(s.Background(islandButtonOver))).Disabled(x.stuck)
			}
			big(t.Refuse, plain, func() { x.act(desk.Action{Do: desk.Refuse, ID: a.ID}, func() { x.next(a.ID) }) }).Disabled(x.stuck)
			if a.Site.Host != "" { // agreed to in the window, with Touch ID
				big(t.AgreeDots, primary, func() { x.rest(); x.Open(pageHome, a.ID) }).Disabled(x.stuck)
				return
			}
			// At once only where the service allows it and all of it shows.
			once := func() bool { return a.Once && !cut.Get() }
			big(func() string {
				if once() {
					return t.Notify.Yes
				}
				return t.AgreeDots
			}, primary, func() {
				do := desk.Agree
				if ui.Untrack(once) {
					do = desk.AgreeOnce
				}
				x.act(desk.Action{Do: do, ID: a.ID, Name: a.From}, func() { x.next(a.ID) })
			}).Disabled(x.stuck)
		})
	})
}

// withoutFinal leaves out the paragraph that final shows in red below. The whole
// text comes before the second yes.
func withoutFinal(a desk.Ask) string {
	if a.Final == "" {
		return a.Text
	}
	parts := strings.Split(a.Text, "\n\n")
	return strings.Join(slices.DeleteFunc(parts, func(p string) bool { return len(parts) > 1 && strings.HasSuffix(p, a.Final) }), "\n\n")
}

// final says what cannot be undone.
func (x *Island) final(a desk.Ask) {
	if a.Final == "" {
		return
	}
	ui.Row().Style(s.Gap(8), s.Align(s.Start), s.Padding(9, 14), s.Radius(12), s.Background(redTint)).Children(func() {
		ui.Icon(icons.TriangleAlert).Style(s.Width(15), s.Height(15), s.Margin(2, 0, 0, 0), s.TextColor(red), s.NoShrink(true))
		ui.Text(x.m.T.Island.Final(a.Final)).Style(normal, s.Grow(1), s.MinWidth(0), s.MaxLines(3))
	})
}

// whole is all of a request, to be read to its end before the second yes.
func (x *Island) whole(a desk.Ask, q *desk.Question) {
	t, at := x.m.T, ui.NewScrollState()
	var in ui.Element
	view := ui.ScrollView().TrackScroll(at)
	view.Style(s.MaxHeight(260), s.Padding(11, 14), s.Radius(12), s.Background(islandInset)).Children(func() {
		ui.Text(q.Detail).Ref(&in).Style(normal)
	})
	size := in.Size()
	read := func() bool { return size.Get().Height > 0 && at.Y() >= at.MaxY()-4 }
	x.final(a)
	ui.Show(func() bool { return !read() }, func() { ui.Text(t.Island.ReadAll).Style(small, s.TextAlign(s.Center)) })
	buttons(func() {
		big(t.Island.Back, plain, func() { x.sure.Set(nil) })
		yes := big(t.Notify.Yes, primary, func() {
			if ui.Untrack(read) {
				x.agree(q)
			}
		}).Disabled(func() bool { return x.stuck() || !read() })
		if a.Final != "" {
			yes.Style(s.Background(s.Hex("#c93a34")), s.Hover(s.Background(s.Hex("#b5322d"))), s.TextColor(s.RGB(255, 255, 255)))
		}
	})
}
