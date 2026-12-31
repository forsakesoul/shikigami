package view

import (
	"encoding/json"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

type fakeUpdater struct{ did []string }

func (f *fakeUpdater) Update()  { f.did = append(f.did, "update") }
func (f *fakeUpdater) Restart() { f.did = append(f.did, "restart") }
func (f *fakeUpdater) Brew()    { f.did = append(f.did, "brew") }
func (f *fakeUpdater) SetAuto(on bool) {
	f.did = append(f.did, map[bool]string{true: "on", false: "off"}[on])
}

func (f *fakeUpdater) SetSteady(on bool) {
	f.did = append(f.did, map[bool]string{true: "steady", false: "at once"}[on])
}
func (f *fakeUpdater) SetReopens(on bool) {
	f.did = append(f.did, map[bool]string{true: "reopens", false: "stays"}[on])
}

// The settings say which version of both this is, and whether it is the
// newest, where the app updates itself.
func TestUpdate(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageHome)
		b.speak(tag)
		b.m.AppVersion = "1.2.3"
		b.tt = ui.NewTester(b.m.Main, 1080, 5000) // it is near the end of a long page
		b.turn(setAbout)                          // with nothing to update it only stands there
		w := b.m.T.Update
		if !b.tt.HasText("1.2.3") || b.tt.HasText(w.Check) {
			t.Errorf("%s: a build that does not update: %q", tag, b.tt.Texts())
		}
		f := &fakeUpdater{}
		b.m.Updater = f
		b.m.Updates.Set(Updates{Auto: true, Checked: b.m.now.Peek()})
		b.alter(func(x *desk.Snapshot) { x.Version, x.Update = "0.79.0", &desk.Update{Latest: "0.79.0"} })
		b.m.page.Set(pageHome)
		b.settle()
		b.turn(setGeneral)
		b.settle()
		b.has(w.Latest, "App 1.2.3 · "+b.m.T.AppName+" 0.79.0")
		b.click(w.Check)
		b.click(w.Auto)
		at := func(u Updates) { t.Helper(); u.Auto = true; b.m.Updates.Set(u); b.settle() }
		b.alter(func(x *desk.Snapshot) { x.Update = &desk.Update{Latest: "0.80.0"} })
		b.has(w.Is, w.Self)
		b.alter(func(x *desk.Snapshot) { x.Update = &desk.Update{Latest: "0.80.0", Failed: true} })
		b.has(w.Failed, w.Why["other"], w.Again)
		b.alter(func(x *desk.Snapshot) { x.Update = &desk.Update{Latest: "0.79.0"} })
		at(Updates{Found: "1.3.0", Ready: true})
		b.has(w.Ready, w.ReadySub, w.Restart)
		at(Updates{Busy: true})
		b.has(w.Checking)
		if b.tt.HasText(w.Check) {
			t.Errorf("%s: the button is there while it looks", tag)
		}
		at(Updates{Busy: true, Percent: 40})
		b.has(w.Loading(40))
		at(Updates{Failed: true, Why: "place"})
		b.has(w.Why["place"], w.Download)
		at(Updates{})
		b.click(w.What)
		b.has(w.This, w.Items(w.Versions()[0])[0].Text, w.Items("0.26.0")[0].Text) // a list and an old paragraph
		if !slices.Equal(f.did, []string{"update", "off"}) {
			t.Errorf("%s: did %q", tag, f.did)
		}
		if f := b.foreign(tag); tag != "zh-Hans" && len(f) > 0 {
			t.Errorf("%s: in Chinese: %q", tag, f)
		}
	}
}

// The card beside every page: only when there is something to do or to read.
func TestNewer(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w, f := b.m.T.Update, &fakeUpdater{}
	b.m.Updater, b.m.AppVersion = f, "1.2.3"
	at := func(u Updates) { t.Helper(); b.m.Updates.Set(u); b.settle() }
	hasNot := func(texts ...string) {
		t.Helper()
		for _, x := range texts {
			if b.tt.HasText(x) {
				t.Errorf("says %q", x)
			}
		}
	}
	// It is on its way by itself, and then waits for a quiet moment.
	for _, u := range []Updates{{Auto: true, Found: "1.3.0"}, {Auto: true, Found: "1.3.0", Ready: true}, {Auto: true, Failed: true, Why: "net"}} {
		at(u)
		hasNot(w.Found("1.3.0"), w.Ready, w.Failed)
		if g := b.m.Glance(); g.Newer != "" || g.Installed {
			t.Error(g)
		}
	}
	at(Updates{Auto: true, Found: "1.3.0", Ready: true, Due: true})
	b.has(w.Ready, w.ReadyLong)
	b.click(w.Restart)
	if g := b.m.Glance(); g.Newer != "1.3.0" || !g.Installed {
		t.Error(g)
	}
	at(Updates{Found: "1.3.0"})
	b.has(w.Found("1.3.0"))
	b.click(w.Do)
	if g := b.m.Glance(); g.Newer != "1.3.0" || g.Installed {
		t.Error(g)
	}
	at(Updates{Auto: true, Busy: true, Percent: 62})
	b.has(w.Checking, w.Loading(62))
	at(Updates{Auto: true, Failed: true, Asked: true, Why: "space"})
	b.has(w.Failed, w.Why["space"])
	b.click(w.Again)
	b.click(w.Close)
	b.settle()
	hasNot(w.Failed)
	if !slices.Equal(f.did, []string{"restart", "update", "update"}) {
		t.Errorf("did %q", f.did)
	}
	at(Updates{Auto: true, Undone: "1.3.0"})
	b.has(w.Undone, w.UndoneSub)
}

// After an update at most three things are said, and each leads to its page.
func TestFresh(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Update
	b.m.Updater = &fakeUpdater{}
	w.News["9.9.9"] = "chats: One\npeople: Two\nThree\nsettings: Four\nFive"
	defer delete(w.News, "9.9.9")
	b.m.Updates.Set(Updates{Auto: true, Fresh: "9.9.9", Lines: "1 2 3 4"})
	b.settle()
	b.has(w.Fresh, "Two", "Four")
	if b.tt.HasText("One") || b.tt.HasText("Five") {
		t.Errorf("says what is known, or too much: %q", b.tt.Texts())
	}
	b.click("Two")
	b.settle()
	if b.m.page.Peek() != pagePeople || b.tt.HasText(w.Fresh) {
		t.Error("does not lead there, or stays", b.m.page.Peek())
	}
}

// What was closed stays closed when the app looks for a new version, by itself
// or as asked, and also once that one is no longer there (#649).
func TestClosedStaysClosed(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	w := b.m.T.Update
	b.m.Updater = &fakeUpdater{}
	w.News["9.9.9"] = "chats: One"
	defer delete(w.News, "9.9.9")
	for title, u := range map[string]Updates{w.Fresh: {Auto: true, Fresh: "9.9.9", Lines: "0"}, w.Undone: {Auto: true, Undone: "9.9.9"}} {
		b.m.Updates.Set(u)
		b.settle()
		b.has(title)
		b.click(w.Close)
		for at, change := range []func(*Updates){
			func(u *Updates) { u.Found = "9.9.10" },
			func(u *Updates) { u.Found = "9.9.11" },
			func(u *Updates) { u.Found = "" },
			func(u *Updates) { u.Busy, u.Asked, u.Hushed = true, true, "" }, // as Update in renew.go
			func(u *Updates) { u.Busy = false },
		} {
			b.m.Updates.Update(func(u Updates) Updates { change(&u); return u })
			b.settle()
			if b.tt.HasText(title) {
				t.Errorf("%q is back after step %d", title, at)
			}
		}
	}
}

// When to update shows only while it does, and what is chosen is said beside
// the version.
func TestPace(t *testing.T) {
	for _, tag := range words.Tags {
		b, f := open(t, demo.Normal, pageHome), &fakeUpdater{}
		b.speak(tag)
		b.m.Updater = f
		b.tt = ui.NewTester(b.m.Main, 1080, 5000)
		w, p := b.m.T.Update, b.m.T.Pace
		news := []desk.Brought{{Version: "0.81.0", Day: "2027-01-01", Text: "Two"}, {Version: "0.80.0", Day: "2026-12-31", Text: "One"}}
		b.alter(func(x *desk.Snapshot) { x.Version, x.Update = "0.79.0", &desk.Update{Latest: "0.81.0", News: news} })
		b.m.Updates.Set(Updates{Auto: true})
		b.turn(setGeneral)
		b.settle()
		b.has(p.When, p.Subs[0], p.Reopen, w.Self)
		b.click(p.Whens[1])
		b.click(p.Reopen)
		if !slices.Equal(f.did, []string{"steady", "stays"}) {
			t.Errorf("%s: did %q", tag, f.did)
		}
		b.m.Updates.Set(Updates{Auto: true, Steady: true, Stays: true, Found: "1.3.0"})
		b.settle()
		b.has(p.Subs[1], p.Wait)
		b.click(w.What)
		b.has(p.Coming, "0.81.0", "Two", "0.80.0", "One", w.This)
		b.click(w.Close)
		b.m.Updates.Set(Updates{Steady: true, Stays: true, Found: "1.3.0", Ready: true, Due: true})
		b.settle()
		b.has(w.Ready, p.Stay, p.Reopen)
		if b.tt.HasText(p.When) {
			t.Errorf("%s: asks when, though it does not update", tag)
		}
		if f := b.foreign(tag); tag != "zh-Hans" && len(f) > 0 {
			t.Errorf("%s: in Chinese: %q", tag, f)
		}
	}
}

// SHOTS=dir draws the settings of a Mac that is behind, and what it misses.
func TestPaceShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range words.Tags {
		for _, dark := range []bool{false, true} {
			b := open(t, demo.Normal, pageHome)
			b.speak(tag)
			b.m.Updater, b.m.AppVersion = &fakeUpdater{}, "0.42.0"
			title := words.For(tag).Update
			news := []desk.Brought{}
			for i, v := range []string{"0.100.0", "0.99.0", "0.98.0"} {
				news = append(news, desk.Brought{Version: v, Text: title.Items([]string{"0.44.0", "0.43.0", "0.42.0"}[i])[0].Text})
			}
			b.alter(func(x *desk.Snapshot) { x.Version, x.Update = "0.97.0", &desk.Update{Latest: "0.100.0", News: news} })
			b.m.Updates.Set(Updates{Auto: true, Steady: true, Found: "0.44.0"})
			b.tt = ui.NewTester(b.m.Main, 1080, 820)
			b.tt.SetDark(dark)
			b.turn(setGeneral)
			b.tt.Advance(time.Second)
			end := tag + map[bool]string{true: "-dark"}[dark] + ".png"
			shoot(t, dir+"/pace-"+end, b.tt.Image())
			b.m.whatsNew.Set(true)
			b.settle()
			b.tt.Advance(time.Second)
			shoot(t, dir+"/pace-news-"+end, b.tt.Image())
		}
	}
}

// Homebrew is offered only where it is, and not while it takes over.
func TestBrew(t *testing.T) {
	for _, tag := range words.Tags {
		b, f := open(t, demo.Normal, pageHome), &fakeUpdater{}
		b.speak(tag)
		b.m.Updater = f
		b.tt = ui.NewTester(b.m.Main, 1080, 5000)
		show := func(u Updates) {
			b.m.page.Set(pageHome)
			b.settle()
			b.m.Updates.Set(u)
			b.turn(setGeneral)
			b.settle()
		}
		w := b.m.T.Update
		show(Updates{Auto: true})
		if b.tt.HasText(w.BrewSub) {
			t.Errorf("%s: offered without Homebrew", tag)
		}
		show(Updates{Auto: true, Brew: true})
		b.has(w.BrewSub)
		b.click(w.Brew)
		if !slices.Equal(f.did, []string{"brew"}) {
			t.Errorf("%s: did %q", tag, f.did)
		}
		b.m.Updates.Set(Updates{Auto: true, Brew: true, Brewing: true})
		b.settle()
		b.has(w.Brewing)
		b.m.Updates.Set(Updates{Auto: true, Brew: true, Unbrewed: true})
		b.settle()
		b.has(w.BrewFailed)
		b.click(w.Again + " Homebrew")
		b.m.Updates.Set(Updates{Auto: true, Brewed: true})
		b.settle()
		b.has(w.Brewed)
	}
}

func TestUnsaved(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	if b.m.Unsaved() {
		t.Error("nothing was begun")
	}
	draft := ui.NewSignal(" ")
	b.m.answers = map[string]*ui.Signal[string]{"a": draft}
	if b.m.Unsaved() {
		t.Error("an empty answer")
	}
	draft.Set("yes, and")
	if !b.m.Unsaved() {
		t.Error("an answer would be lost")
	}
}

// Every version of the app that is written by hand says what it brought.
func TestNews(t *testing.T) {
	b, err := os.ReadFile("../mygo.json")
	if err != nil {
		t.Fatal(err)
	}
	var app struct{ Version string }
	if err := json.Unmarshal(b, &app); err != nil {
		t.Fatal(err)
	}
	for _, tag := range words.Tags {
		if n := words.For(tag).Update.News; n[app.Version] == "" && n["next"] == "" {
			t.Errorf("words/update.go does not say in %s what %s brought", tag, app.Version)
		}
	}
}

// SHOTS=dir draws them, to look at.
func TestUpdateShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range words.Tags {
		for _, dark := range []bool{false, true} {
			for name, u := range map[string]Updates{
				"ready": {Auto: true, Found: "0.28.0", Ready: true, Due: true, Brew: true}, "found": {Found: "0.28.0"}, "fresh": {Auto: true, Fresh: words.For(tag).Update.Versions()[0], Lines: "0 1 2 3"},
				"going": {Auto: true, Busy: true, Percent: 62}, "failed": {Auto: true, Failed: true, Asked: true, Why: "net"}, "undone": {Auto: true, Undone: "0.28.0"},
			} {
				b := open(t, demo.Normal, pageHome)
				b.d.Speak(tag)
				b.m.Speak(words.For(tag))
				b.settle()
				u.Checked = b.m.now.Peek().Add(-12 * time.Minute)
				b.m.Updater, b.m.AppVersion = &fakeUpdater{}, "0.21.0"
				b.m.Updates.Set(u)
				b.alter(func(x *desk.Snapshot) {
					x.Version, x.Update = "0.79.0", &desk.Update{Latest: "0.79.0", Checked: u.Checked}
				})
				draw := func(what string, w, h float32, view func()) {
					b.tt = ui.NewTester(view, w, h)
					b.tt.SetDark(dark)
					b.settle()
					b.tt.Advance(time.Second)
					shoot(t, dir+"/"+name+"-"+what+"-"+tag+map[bool]string{true: "-dark"}[dark]+".png", b.tt.Image())
				}
				draw("home", 1080, 720, b.m.Main)
				draw("panel", 320, 520, b.m.Panel(func() {}, func() {}))
				if name == "fresh" {
					b.m.whatsNew.Set(true)
					draw("news", 1080, 720, b.m.Main)
					b.m.whatsNew.Set(false)
				}
				if name == "ready" {
					b.turn(setGeneral)
					draw("settings", 1080, 2600, b.m.Main)
				}
			}
		}
	}
}
