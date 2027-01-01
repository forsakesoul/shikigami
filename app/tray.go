package main

import (
	"bytes"
	"fmt"
	"image/png"
	"strings"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/view"
)

// mark draws the fox's head for the menu bar, which tints it: faint while
// nothing is answered.
func mark(faint bool) []byte {
	ink := s.RGB(0, 0, 0)
	if faint {
		ink = s.RGBA(0, 0, 0, 0.4)
	}
	img := ui.Render(func() {
		ui.Current().Root().Style(s.Background(s.Transparent), s.Align(s.Center), s.Justify(s.Center))
		ui.Icon(icons.Head).Style(s.Width(17), s.Height(17), s.TextColor(ink))
	}, 18, 18, 2)
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

func (a *app) icon() (err error) {
	a.tray, err = mygo.NewTray(mygo.TrayOptions{ID: "status", Icon: mark(false), IconIsTemplate: true, ToolTip: a.t.AppName})
	if err != nil {
		return err
	}
	a.tray.OnClick(a.togglePanel)
	a.tray.OnRightClick(func() {
		if a.panel != nil {
			a.panel.Close()
		}
		a.tray.SetMenu(mygo.NewMenu(a.iconMenu()))
		defer a.tray.SetMenu(nil)
		a.tray.PopUpMenu()
	})
	a.show(a.shown)
	return nil
}

// show says in the menu bar how things are: how many requests wait, or that
// something is wrong.
func (a *app) show(g view.Glance) {
	a.shown = g
	if a.tray == nil {
		return
	}
	title, asks := "", 0
	switch {
	case g.Trouble:
		title = "!"
	case g.Asks > 0:
		title, asks = fmt.Sprint(g.Asks), g.Asks
	}
	_ = a.tray.SetIcon(mark(g.Paused || g.Trouble || !g.Ready), true)
	label := a.t.Tray(g.Title, asks)
	if g.Newer != "" {
		how := a.t.Update.Found(g.Newer)
		if g.Installed {
			// Only this takes the user.
			title, how = strings.TrimSpace(title+" ↑"), a.t.Update.Ready
		}
		label += " · " + how
	}
	a.tray.SetTitle(title)
	a.tray.SetToolTip(label)
	a.tray.SetAccessibilityLabel(label)
}

// panelOptions configures the menu bar panel as a non-activating flyout rather
// than a system NSPopover: on macOS with multiple displays, NSPopover anchors
// to the status item's single window instead of the clicked display's copy and
// activates the app, which misplaces the panel and steals focus away from the
// other screen.
func (a *app) panelOptions() mygo.FlyoutOptions {
	return mygo.FlyoutOptions{
		Tray: a.tray, Placement: mygo.PlacementBottom, Gap: 4, FitContent: true,
		Width: 320, Height: 300, MinWidth: 320, MaxWidth: 320, MaxHeight: 560,
		Focusable: !quietly, Shadow: true, CornerRadius: 12,
		Content: ui.View(a.m.Panel(a.open, mygo.App.Quit)),
	}
}

func (a *app) togglePanel() {
	if a.panel != nil {
		a.panel.Close()
		return
	}
	a.panel = mygo.NewFlyout(a.panelOptions())
	a.panel.OnClosed(func() { a.panel = nil; a.inFront() })
	a.inFront()
}

// inFront tells the service whether the user has the app in front of them.
func (a *app) inFront() {
	if a.link != nil {
		a.link.Front(a.focused || a.panel != nil)
	}
}
