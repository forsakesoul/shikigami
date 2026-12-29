package main

import (
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/internal/screen"
	"github.com/leeguooooo/shikigami/app/view"
)

// leftFor is how long nobody touched the Mac when a card has nobody to see it.
const leftFor = 3 * time.Minute

// island makes the window at the top of the screen for what waits.
func (a *app) island() {
	x := view.NewIsland(a.m)
	win := mygo.NewWindow(mygo.WindowOptions{
		Title: a.t.AppName, Width: view.IslandWidth, Height: view.IslandHeight,
		Panel: true, Frameless: true, Transparent: true, DisableFocus: true, DisableShadow: true,
		DisableResize: true, DisableMove: true, Hidden: true,
		Content: ui.View(x.View),
	})
	screen.Float(win.NativeHandle())
	x.Where = func(open bool) view.Setting {
		now := screen.Look()
		if len(now.Displays) == 0 {
			return view.Setting{Hidden: true}
		}
		if islandOn > 0 && islandOn <= len(now.Displays) {
			now.Active = islandOn - 1
		}
		d := now.Displays[now.Active]
		if !open {
			mid := d.Frame.X + d.Frame.W/2
			if d.Notch.W > 0 {
				mid = d.Notch.X + d.Notch.W/2
			}
			win.SetPosition(int(mid)-view.IslandWidth/2, int(d.Frame.Y))
		}
		var notch [2]float32
		if d.Notch.W > 0 {
			notch = [2]float32{float32(d.Notch.W), float32(max(d.Bar, d.Notch.H))}
		}
		return view.Setting{
			Hidden: now.Locked, Film: d.Film, Shared: now.Watched, Idle: now.Idle > leftFor,
			Slim: d.Full && d.Notch.W == 0, Notch: notch, Bar: float32(d.Bar),
		}
	}
	shown := false
	x.Region = func(parts []ui.Rect) {
		if shown = len(parts) > 0; !shown {
			win.SetInputRegion([]mygo.Rectangle{})
			// Once it has drawn itself in.
			time.AfterFunc(time.Second, func() {
				mygo.RunOnMain(func() {
					if !shown {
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
	a.isle = x
	// At once, not when somebody next looks.
	mygo.Power.OnLockScreen(func() { win.Hide() })
	mygo.Power.OnUnlockScreen(func() {
		if shown {
			win.ShowInactive()
		}
	})
}

// onIsland has the island show a notification, if that is its place now.
func (a *app) onIsland(n desk.Notice) bool {
	if a.isle == nil || !a.isle.Tell(n) {
		return false
	}
	if n.Sound {
		screen.Ring()
	}
	go a.link.Showed(n.ID, "island")
	return true
}
