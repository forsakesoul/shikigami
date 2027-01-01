package view

import (
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// A marker can travel between rows of this sidebar without moving their labels.
type sidebarMarker struct{ model *Model }

func (m *Model) marker(id string) {
	ui.Show(func() bool { return m.page.Get() == id }, func() {
		ui.Box().Style(s.Position(s.Absolute), s.Left(-6), s.Top(4), s.Bottom(4), s.Width(3), s.Radius(2), s.Background(accent),
			ui.Animate(&ui.Transition{Match: sidebarMarker{m}, Animation: ui.Animation{Duration: 260 * time.Millisecond}}))
	})
}

// Animate the rows in reading order only as the group opens. A change of
// status within a row leaves both its position and its animation alone.
func arrive(index int) s.Attr {
	a := ui.Animation{Duration: 240 * time.Millisecond, Delay: time.Duration(min(index, 5)) * 34 * time.Millisecond}
	y := ui.NewAnimated(16, a)
	alpha := ui.NewAnimated(0, a)
	y.Set(0)
	alpha.Set(1)
	return s.Of(ui.LivePose(ui.AnimatedPose{Y: y}), ui.LiveOpacity(alpha))
}

// Keep the outer box mounted so it can measure both heights. The body
// leaves the focus order immediately when closed.
func accordion(open func() bool, body func()) {
	ui.Column().Style(s.NoShrink(true), s.Overflow(s.Clip),
		ui.Animate(&ui.Transition{Height: true, Animation: ui.Animation{Duration: 220 * time.Millisecond}})).Children(func() {
		ui.Show(open, body)
	})
}

var rollCount = ui.ContentTransition{Numeric: true, Animation: ui.Animation{Duration: 280 * time.Millisecond}}
var changeTitle = ui.ContentTransition{Morph: true, Animation: ui.Animation{Duration: 240 * time.Millisecond}}

// Only the full-sized tiles take part, never the overlapping icons on
// the collapsed row for less common tools.
type toolTile struct {
	model *Model
	id    string
}

func (m *Model) toolFlight(id string) s.Attr {
	return ui.Animate(&ui.Transition{Match: toolTile{m, id}, Fly: true, ScaleContent: true, Animation: ui.Animation{Duration: 320 * time.Millisecond}})
}

// Follow the pointer inside the illustration, behind the text and controls.
// Resting the pointer or leaving the banner stops all repaint requests.
func spotlight(banner ui.Element) func(*ui.Painter, ui.Rect) {
	var at ui.Point
	power := ui.NewAnimated(0, ui.Animation{Duration: 180 * time.Millisecond})
	banner.OnPointerMove(func(x, y float32) {
		at = ui.Point{X: x, Y: y}
		if power.Target() == 0 {
			power.Set(1)
		}
		banner.Repaint()
	}).OnHover(func(in bool) {
		if !in {
			power.Set(0)
			banner.Repaint()
		}
	})
	return func(p *ui.Painter, r ui.Rect) {
		if p.ReduceMotion() || r.W <= 0 || r.H <= 0 {
			return
		}
		if !power.Settled() {
			p.AnimationFrame()
		}
		if v := power.Get(); v > 0 {
			p.FillRadialGradient(r, ui.RadialGradient{Center: ui.Point{X: at.X / r.W, Y: at.Y / r.H}, Radius: 174, Stops: []ui.GradientStop{{Color: veil(.18 * v)}, {At: 1, Color: veil(0)}}}, 18)
		}
	}
}
