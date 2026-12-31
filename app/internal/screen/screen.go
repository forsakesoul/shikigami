// Package screen tells what mygo does not: where the notch is, which display
// the user works on, and whether they should not be disturbed now. It reads
// where windows are, never what is in them.
package screen

import "time"

// Rect is in points from the top left corner of the primary display.
type Rect struct{ X, Y, W, H float64 }

func (r Rect) holds(x, y float64) bool {
	return x >= r.X && x < r.X+r.W && y >= r.Y && y < r.Y+r.H
}

type Display struct {
	// ID stays the same when the display is plugged in again, Name is what the
	// system calls it.
	ID, Name string
	Frame    Rect
	// Notch is the cut in the top edge, without a width where there is none.
	Notch Rect
	// Bar is the height of the menu bar, 0 where none shows.
	Bar float64
	// Full: a window fills the whole display. Film: one of an app that keeps
	// the display awake, as for a film, a talk or a call.
	Full, Film bool
}

type State struct {
	Displays []Display
	// Active is the index of the display that the user works on.
	Active int
	// Locked: the screen is locked, or somebody else is at it.
	Locked bool
	// Watched: the screen is being shared or recorded.
	Watched bool
	// Idle is how long nobody has touched the Mac.
	Idle time.Duration
	// hides: the user has the menu bar only come out for the pointer.
	hides bool
}

// window is what Look needs to know of one, the front one first.
type window struct {
	pid, layer int
	at         Rect
}

// fills tells whether w leaves nothing free but what is beside the notch.
func (d Display) fills(w Rect) bool {
	return w.X <= d.Frame.X && w.X+w.W >= d.Frame.X+d.Frame.W && w.Y <= d.Frame.Y+d.Notch.H && w.Y+w.H >= d.Frame.Y+d.Frame.H
}

// barLayer is the level of the menu bar's own window.
const barLayer = 24

// bar is how much of the display a window takes as its menu bar, or 0. The bar
// of a display is as wide as that. One that is hidden is above the edge or not
// on the screen, and a display without one of its own has no such window.
func (d Display) bar(w window) float64 {
	if w.layer != barLayer || w.at.Y != d.Frame.Y || w.at.X > d.Frame.X || w.at.X+w.at.W < d.Frame.X+d.Frame.W || w.at.H > 60 {
		return 0
	}
	return w.at.H
}

// place finds what the windows tell about the displays. front is the process of
// the app in front, own is this one, and awake are those that keep the display
// on.
func (s *State) place(list []window, front, own int, awake map[int]bool, pointer Rect) {
	at := -1
	for _, w := range list {
		if w.pid == own || w.layer < 0 {
			continue
		}
		for i := range s.Displays {
			d := &s.Displays[i]
			if !d.Frame.holds(w.at.X+w.at.W/2, w.at.Y+w.at.H/2) {
				continue
			}
			// The system may count none of a second display as taken although its
			// menu bar shows. One that only comes out for the pointer does not
			// count: the island would jump away from it.
			if d.Bar == 0 && !s.hides {
				d.Bar = d.bar(w)
			}
			if d.fills(w.at) {
				d.Full = d.Full || w.layer == 0
				d.Film = d.Film || awake[w.pid]
			}
			if at < 0 && w.pid == front && w.layer == 0 && w.at.W >= 80 && w.at.H >= 80 {
				at = i
			}
		}
	}
	for i := range s.Displays {
		if s.Displays[i].Full {
			s.Displays[i].Bar = 0
		}
		if at < 0 && s.Displays[i].Frame.holds(pointer.X, pointer.Y) {
			at = i
		}
	}
	s.Active = max(at, 0)
}
