package main

import (
	"slices"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/internal/screen"
	"github.com/leeguooooo/shikigami/app/view"
)

// leftFor is how long nobody touched the Mac when a card has nobody to see it.
const leftFor = 3 * time.Minute

// isle is the island of one display.
type isle struct {
	*view.Island
	win   *mygo.Window
	shown bool
}

// islands makes the first window at the top of the screen for what waits. The
// other displays get theirs once there is something to show.
func (a *app) islands() {
	a.island()
	a.moved()
	mygo.Screen.OnDisplaysChanged(a.moved)
	// At once, not when somebody next looks.
	mygo.Power.OnLockScreen(func() {
		for _, x := range a.isles {
			x.win.Hide()
		}
	})
	mygo.Power.OnUnlockScreen(func() {
		for _, x := range a.isles {
			if x.shown {
				x.win.ShowInactive()
			}
		}
	})
}

// island makes the window for one more display.
func (a *app) island() {
	at := len(a.isles)
	x := &isle{}
	if at == 0 {
		x.Island = view.NewIsland(a.m)
	} else {
		x.Island = a.isles[0].Another()
	}
	a.isles = append(a.isles, x)
	win := mygo.NewWindow(mygo.WindowOptions{
		Title: a.t.AppName, Width: view.IslandWidth, Height: view.IslandHeight,
		Panel: true, Frameless: true, Transparent: true, DisableFocus: true, DisableShadow: true,
		DisableResize: true, DisableMove: true, Hidden: true,
		Content: ui.View(x.View),
	})
	x.win = win
	screen.Float(win.NativeHandle())
	x.Where = func() view.Setting {
		now := screen.Look()
		if at == 0 && len(now.Displays) > len(a.isles) {
			go mygo.RunOnMain(func() {
				for len(a.isles) < len(now.Displays) {
					a.island()
				}
			})
		}
		if at >= len(now.Displays) {
			return view.Setting{Hidden: true} // unplugged
		}
		if islandOn > 0 && islandOn <= len(now.Displays) {
			now.Active = islandOn - 1
		}
		place := a.m.IslandAt.Peek()
		if only := place.On(screens(now)); only >= 0 {
			if at != only {
				return view.Setting{Hidden: true}
			}
			now.Active = only // cards come up there, wherever the user works
		}
		d := now.Displays[at]
		if islandOn < 0 {
			d.Notch = screen.Rect{}
		}
		if place.Side != view.Middle {
			d.Notch = screen.Rect{} // it is not around it
		}
		mid := d.Frame.X + d.Frame.W/2
		var notch [2]float32
		if d.Notch.W > 0 {
			mid = d.Notch.X + d.Notch.W/2
			notch = [2]float32{float32(d.Notch.W), float32(max(d.Bar, d.Notch.H))}
		}
		left, top := int(mid)-view.IslandWidth/2, int(d.Frame.Y)
		if place.Side != view.Middle {
			left = place.WindowLeft(d.Frame.X, d.Frame.W)
		}
		if wasLeft, wasTop := win.Position(); left != wasLeft || top != wasTop {
			win.SetPosition(left, top)
		}
		return view.Setting{
			Hidden: now.Locked, Aside: at != now.Active, Film: d.Film, Shared: now.Watched, Idle: now.Idle > leftFor,
			Slim: d.Full && d.Notch.W == 0, Notch: notch, Bar: float32(d.Bar), Side: place.Side,
		}
	}
	x.Region = func(parts []ui.Rect) {
		if x.shown = len(parts) > 0; !x.shown {
			win.SetInputRegion([]mygo.Rectangle{})
			// Once it has drawn itself in.
			time.AfterFunc(time.Second, func() {
				mygo.RunOnMain(func() {
					if !x.shown {
						win.Hide()
					}
				})
			})
			return
		}
		region := make([]mygo.Rectangle, len(parts))
		for i, p := range parts {
			region[i] = mygo.Rectangle{X: int(p.X), Y: int(p.Y), Width: int(p.W), Height: int(p.H)}
		}
		win.SetInputRegion(region)
		if !win.IsVisible() {
			win.ShowInactive()
		}
	}
	x.Open = func(page, ask string) {
		a.m.Go(page)
		a.open()
		if ask != "" {
			a.m.Ask(ask)
		}
	}
}

// onIsland has the island where the user works show a notification, if that is
// its place now.
func (a *app) onIsland(n desk.Notice) bool {
	if !slices.ContainsFunc(a.isles, func(x *isle) bool { return x.Tell(n) }) {
		return false
	}
	if n.Sound {
		screen.Ring()
	}
	go a.link.Showed(n.ID, "island")
	return true
}
