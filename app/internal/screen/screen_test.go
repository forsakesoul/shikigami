package screen

import "testing"

// The system tells of no menu bar on the outer display.
func TestBarOfItsWindow(t *testing.T) {
	frame := Rect{1512, -98, 1920, 1080}
	bar := window{1, barLayer, Rect{1512, -98, 1920, 30}}
	for name, c := range map[string]struct {
		list  []window
		hides bool
		want  float64
	}{
		"its bar shows":                      {list: []window{bar}, want: 30},
		"no bar of its own":                  {list: []window{{1, barLayer, Rect{0, 0, 1512, 33}}}},
		"out for the pointer":                {list: []window{bar}, hides: true},
		"drawn in, above the edge":           {list: []window{{1, barLayer, Rect{1512, -128, 1920, 30}}}},
		"below a window that fills all":      {list: []window{bar, {7, 0, frame}}},
		"above a window that leaves it free": {list: []window{bar, {7, 0, Rect{1512, -68, 1920, 1050}}}, want: 30},
		"something else at that level":       {list: []window{{7, barLayer, Rect{1600, -98, 300, 30}}, {7, barLayer, frame}}},
	} {
		s := State{Displays: []Display{{Frame: Rect{0, 0, 1512, 982}, Bar: 33}, {Frame: frame}}, hides: c.hides}
		s.place(c.list, 0, 9, nil, Rect{})
		if got := s.Displays[1].Bar; got != c.want {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
		if s.Displays[0].Bar != 33 {
			t.Errorf("%s: the other display has %v", name, s.Displays[0].Bar)
		}
	}
}

func TestPlace(t *testing.T) {
	inner := Display{Frame: Rect{0, 0, 1800, 1169}, Notch: Rect{790, 0, 220, 38}, Bar: 39}
	outer := Display{Frame: Rect{0, -1080, 1920, 1080}, Bar: 30}
	const app, player, own = 7, 8, 9
	for name, c := range map[string]struct {
		list       []window
		awake      map[int]bool
		pointer    Rect
		active     int
		full, film bool // of the outer display
	}{
		"the window in front counts, not the pointer": {list: []window{{app, 0, Rect{100, -900, 800, 600}}}, pointer: Rect{X: 5, Y: 5}, active: 1},
		"nothing in front: the pointer":               {pointer: Rect{X: 5, Y: -5}, active: 1},
		"our own window does not count":               {list: []window{{own, 0, Rect{0, -1080, 1920, 1080}}}, pointer: Rect{X: 5, Y: 5}},
		"a terminal that fills the screen is no film": {list: []window{{app, 0, Rect{0, -1080, 1920, 1080}}}, active: 1, full: true},
		"a player that keeps the screen on is one":    {list: []window{{player, 0, Rect{0, -1080, 1920, 1080}}}, awake: map[int]bool{player: true}, pointer: Rect{X: 5, Y: 5}, full: true, film: true},
	} {
		s := State{Displays: []Display{inner, outer}}
		s.place(c.list, app, own, c.awake, c.pointer)
		if d := s.Displays[1]; s.Active != c.active || d.Full != c.full || d.Film != c.film || (d.Bar == 0) != c.full {
			t.Errorf("%s: display %d, %+v", name, s.Active, d)
		}
	}
}
