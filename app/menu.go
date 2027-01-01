package main

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/view"
)

// The menu at the top of the screen and the one of the icon in the menu bar
// have the same names, pictures, keys and order as the sidebar: view.Places.

const pauseKey = "CmdOrCtrl+Shift+P"

// picture is nil for an item that needs none.
func picture(of *ui.SVG) *mygo.MenuIcon {
	if of == nil {
		return nil
	}
	return view.MenuIcon(of)
}

func item(label string, icon *ui.SVG, do func()) *mygo.MenuItem {
	return &mygo.MenuItem{Label: label, Icon: picture(icon), Click: func(*mygo.MenuItem, *mygo.Window) { do() }}
}

// keyed gives an item its shortcut.
func keyed(i *mygo.MenuItem, key string) *mygo.MenuItem {
	i.Accelerator = key
	return i
}

// keys name the shortcuts of the pages as a menu does.
var keys = map[ui.Key]string{ui.Key1: "1", ui.Key2: "2", ui.Key3: "3", ui.Key4: "4", ui.Key5: "5", ui.Key6: "6", ui.Key7: "7", ui.Key8: "8", ui.Key9: "9", ui.KeyComma: ","}

func (a *app) page(p view.Place) *mygo.MenuItem {
	i := item(p.Label, p.Icon, func() { a.visit(p.ID) })
	if k := keys[p.Key]; k != "" {
		i.Accelerator = "CmdOrCtrl+" + k
	}
	return i
}

func (a *app) visit(page string) { a.m.Visit(page); a.open() }

// settings is where a Mac has it: with dots, apart from the pages.
func (a *app) settings() *mygo.MenuItem {
	return keyed(item(a.t.Settings+"…", icons.Settings, func() { a.visit("settings") }), "CmdOrCtrl+,")
}

// duty says how things are, what mends them and what waits, and has the switch
// for all of it.
func (a *app) duty() []*mygo.MenuItem {
	g := a.shown
	now := item(g.Title, nil, func() { a.visit("home") })
	now.Subtitle = short(g.Sub)
	if g.Icon != nil {
		now.Icon = view.MoodIcon(g.Icon)
	}
	out := []*mygo.MenuItem{now}
	if g.Fix != "" {
		out = append(out, item(g.Fix, icons.RefreshCw, func() { a.m.Mend(a.open) }))
	}
	if t := a.t.Update; g.Newer != "" && a.fresh != nil {
		if g.Installed {
			out = append(out, item(t.Ready+" · "+t.Restart, icons.Download, a.fresh.Restart))
		} else {
			out = append(out, item(t.Found(g.Newer)+" · "+t.Do, icons.Download, a.fresh.Update))
		}
	}
	if g.Asks > 0 {
		wait := item(a.t.ForYou, icons.Inbox, func() { a.visit("home") })
		wait.Badge, wait.BadgeShape, wait.BadgeColor = fmt.Sprint(g.Asks), mygo.BadgeShapePill, "#d0453e"
		out = append(out, wait)
	}
	all := item(a.t.PauseAll, icons.Pause, a.m.Toggle)
	if g.Paused {
		all = item(a.t.ResumeAll, icons.Play, a.m.Toggle)
	}
	all.Disabled = !g.Ready
	out = append(out, mygo.Separator(), keyed(all, pauseKey))
	if label, do := a.m.LeaveItem(); label != "" {
		out = append(out, item(label, icons.Sun, func() { a.open(); do() }))
	}
	if label, do := a.m.WatchItem(a.open); label != "" {
		out = append(out, item(label, icons.SquareTerminal, do))
	}
	return out
}

// short is as much as a menu has room for.
func short(text string) string {
	text, _, _ = strings.Cut(text, "\n")
	if r := []rune(text); len(r) > 60 {
		return string(r[:59]) + "…"
	}
	return text
}

func (a *app) helps() (out []*mygo.MenuItem) {
	all := a.m.Helps()
	for i, x := range all {
		if i == len(all)-1 {
			out = append(out, mygo.Separator())
		}
		out = append(out, item(x.Label, x.Icon, func() {
			if x.Here {
				a.open()
			}
			x.Do()
		}))
	}
	return out
}

// tongues is the choice of the language, for a menu.
func (a *app) tongues() *mygo.MenuItem {
	var all []*mygo.MenuItem
	for i, x := range a.m.Tongues() {
		all = append(all, &mygo.MenuItem{Label: x.Name, Type: mygo.MenuItemRadio, Checked: x.On, Click: func(*mygo.MenuItem, *mygo.Window) { a.m.SetLanguage(x.Tag) }})
		if i == 0 {
			all = append(all, mygo.Separator())
		}
	}
	return &mygo.MenuItem{Label: a.t.Tongue(), Icon: picture(icons.Globe), Submenu: all}
}

// looks is the choice between light and dark.
func (a *app) looks() *mygo.MenuItem {
	var all []*mygo.MenuItem
	for i, name := range a.t.Appearances {
		all = append(all, &mygo.MenuItem{Label: name, Type: mygo.MenuItemRadio, Checked: a.m.Appearance.Peek() == i, Click: func(*mygo.MenuItem, *mygo.Window) { a.m.Appearance.Set(i) }})
	}
	return &mygo.MenuItem{Label: a.t.Appearance, Icon: picture(icons.Sun), Submenu: all}
}

// menu is the one at the top of the screen. It is made anew when what it says
// changes.
func (a *app) menu() { mygo.App.SetMenu(mygo.NewMenu(a.bar())) }

func (a *app) bar() []*mygo.MenuItem {
	t := a.t
	own := []*mygo.MenuItem{{Role: mygo.RoleAbout}}
	if a.fresh != nil {
		own = append(own, item(t.CheckUpdates, nil, func() { a.visit("settings"); a.fresh.Update() }))
	}
	own = append(own, mygo.Separator(), a.settings(), a.tongues(), mygo.Separator(),
		&mygo.MenuItem{Role: mygo.RoleServices}, mygo.Separator(),
		&mygo.MenuItem{Role: mygo.RoleHide}, &mygo.MenuItem{Role: mygo.RoleHideOthers}, &mygo.MenuItem{Role: mygo.RoleUnhide}, mygo.Separator(),
		&mygo.MenuItem{Role: mygo.RoleQuit})
	var pages []*mygo.MenuItem
	last := 0
	for _, p := range a.m.Places() {
		if p.ID == "settings" {
			continue // beside the app's name, as everywhere on a Mac
		}
		if p.Group != last {
			pages, last = append(pages, mygo.Separator()), p.Group
		}
		pages = append(pages, a.page(p))
	}
	pages = append(pages, mygo.Separator(),
		keyed(item(t.Search, icons.Search, func() { a.open(); a.m.Find() }), "CmdOrCtrl+K"),
		a.looks(), &mygo.MenuItem{Role: mygo.RoleToggleFullScreen})
	menus := []*mygo.MenuItem{
		{Label: t.AppName, Submenu: own},
		{Role: mygo.RoleEditMenu},
		{Label: t.MenuDuty, Submenu: append(a.duty(), item(t.Menu.Choose, icons.Plus, func() { a.visit("chats") }))},
		{Label: t.MenuView, Submenu: pages},
	}
	if a.demo != nil {
		menus = append(menus, &mygo.MenuItem{Label: t.MenuScenes, Submenu: a.scenes()})
	}
	return append(menus, &mygo.MenuItem{Role: mygo.RoleWindowMenu}, &mygo.MenuItem{Role: mygo.RoleHelp, Label: t.Menu.Help, Submenu: a.helps()})
}

// iconMenu is the one of the icon in the menu bar: how things are first, then
// the pages used most.
func (a *app) iconMenu() []*mygo.MenuItem {
	items := append(a.duty(), mygo.Separator(), item(a.t.OpenApp, icons.House, a.open))
	for _, p := range a.m.Places() {
		if p.ID == "chats" || p.ID == "sessions" {
			items = append(items, a.page(p))
		}
	}
	return append(items, mygo.Separator(),
		a.tongues(), a.settings(), &mygo.MenuItem{Label: a.t.Menu.Help, Icon: picture(icons.Help), Submenu: a.helps()}, mygo.Separator(),
		keyed(item(a.t.Quit, nil, mygo.App.Quit), "CmdOrCtrl+Q"))
}
