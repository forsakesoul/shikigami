package main

import (
	"context"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/keep"
	"github.com/leeguooooo/shikigami/app/view"
)

// The app stays in the menu bar for weeks, and a new version that is
// downloaded runs only when it starts again. The window offers that, and else
// the app starts again by itself while nobody uses it.
const (
	awayClosed = time.Minute
	awayOpen   = 15 * time.Minute
	// awayTyping is for a window that was left in the middle of a text field.
	awayTyping = 2 * time.Hour
)

// inUse is what keeps the app from starting again.
type inUse struct {
	window, panel, pairing bool
	// unsaved: a question is open, or something written was not sent.
	unsaved, typing bool
	// away is how long nobody touched the Mac, and behind for how long another
	// app has been in front.
	away, behind time.Duration
}

func (u inUse) mayRenew() bool {
	switch {
	case u.panel || u.pairing || u.unsaved || u.away < awayClosed:
		return false
	case !u.window:
		return true
	case u.typing:
		return u.away >= awayTyping
	}
	return max(u.away, u.behind) >= awayOpen
}

// How the window comes back after an update.
const (
	backClosed = "closed"
	backOpen   = "open"  // behind the others
	backFront  = "front" // the user asked for it
)

// renewArgs start the new version as this one was left, on its page.
func renewArgs(page, back string) []string { return []string{"-renewed", back, "-page", page} }

// GitHub answers a computer 60 times an hour, and several may share one address.
const (
	lookEvery = time.Hour
	lookAgain = 10 * time.Minute // at the earliest, on waking or opening, and after a failure
	lookFirst = 10 * time.Second // the network may need a moment
	tellAfter = 3                // failures in a row
)

// updates keeps the app current, and with a click shikigami too. In the
// background shikigami does that itself.
type updates struct {
	a      *app
	choice keep.Auto
	turn   keep.Turn
	nudge  chan struct{}

	// looking is held by whoever looks or installs.
	looking sync.Mutex
	found   string    // the version that is installed
	due     time.Time // when the one that was found is installed; zero for none
	left    time.Time
}

func (a *app) keepCurrent(dir string, first bool) {
	u := &updates{a: a, choice: keep.Auto{Home: a.link.Home(), Old: filepath.Join(dir, "updater.json")}, turn: keep.Turn{File: filepath.Join(dir, "turn.json"), Home: a.link.Home(), Place: keep.Place()}, nudge: make(chan struct{}, 1)}
	a.fresh = u
	a.m.Updater = u
	a.m.Updates.Set(view.Updates{Auto: u.choice.On(), Fresh: became(filepath.Join(dir, "version"), a.m.AppVersion, first)})
	a.link.Renews = u.choice.On
	go func() {
		if a.link.CanBrew() {
			u.show(func(x *view.Updates) { x.Brew = true })
		}
	}()
	mygo.Power.OnResume(u.soon)
	go u.keep()
}

// became is this version when it is the first start of it, and "" else, or when
// there was none before. It notes the version for the next start.
func became(file, now string, first bool) string {
	b, err := os.ReadFile(file)
	was := strings.TrimSpace(string(b))
	if was == now {
		return ""
	}
	if err := os.WriteFile(file, []byte(now+"\n"), 0o644); err != nil {
		log.Println("update:", err)
		return "" // it would be said at every start
	}
	if err != nil && !first || desk.Older(was, now) {
		return now
	}
	return ""
}

// soon looks now, unless that was just done.
func (u *updates) soon() {
	select {
	case u.nudge <- struct{}{}:
	default:
	}
}

func (u *updates) keep() {
	next := time.NewTimer(lookFirst)
	var last time.Time
	fails := 0
	for {
		select {
		case <-u.nudge:
			if time.Since(last) >= lookAgain {
				next.Reset(lookFirst)
			}
			continue
		case <-next.C:
		}
		last = time.Now()
		if err := u.look(u.choice.On(), false); err != nil {
			log.Println("update:", err)
			next.Reset(min(lookAgain<<min(fails, 3), lookEvery))
			if fails++; fails == tellAfter {
				u.show(func(x *view.Updates) { x.Failed = true })
			}
			continue
		}
		fails = 0
		next.Reset(u.pause(time.Now()))
	}
}

// show changes what the windows say.
func (u *updates) show(change func(*view.Updates)) {
	mygo.RunOnMain(func() {
		u.a.m.Updates.Update(func(x view.Updates) view.Updates { change(&x); return x })
	})
}

// pause is how long until the next look: an hour, or less when its turn comes.
func (u *updates) pause(now time.Time) time.Duration {
	u.looking.Lock()
	defer u.looking.Unlock()
	if u.due.IsZero() {
		return lookEvery
	}
	return min(lookEvery, max(u.due.Sub(now), time.Minute))
}

// withdrawn: this very version was taken back, so its page is gone. Whoever has
// it gets the next one without waiting for a turn.
func withdrawn(ctx context.Context, page string) bool {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, page, nil)
	if err != nil {
		return false
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return false
	}
	_ = res.Body.Close()
	return res.StatusCode == http.StatusNotFound
}

const releasePage = "https://github.com/leeguooooo/shikigami/releases/tag/app-v"

// look looks for a new version of the app, and installs it: at once when the
// user asked, and else when it is this computer's turn.
func (u *updates) look(install, asked bool) error {
	u.looking.Lock()
	defer u.looking.Unlock()
	if u.found != "" {
		return nil // it runs at the next start, which looks again
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	defer cancel()
	up, err := mygo.Updater.Check(ctx)
	if err != nil {
		return err
	}
	now := time.Now()
	u.due = time.Time{}
	if up == nil {
		u.turn.Over()
		u.show(func(x *view.Updates) { x.Found, x.Checked, x.Failed, x.Later = "", now, false, false })
		return nil
	}
	u.show(func(x *view.Updates) { x.Found, x.Checked = up.Version, now })
	if !install {
		return nil
	}
	if !asked {
		if due := u.turn.Due(up.Version, now); now.Before(due) && !withdrawn(ctx, releasePage+u.a.m.AppVersion) {
			u.due = due
			u.show(func(x *view.Updates) { x.Later, x.Failed = true, false })
			return nil
		}
	}
	u.show(func(x *view.Updates) { x.Later = false })
	if err := up.Install(ctx, nil); err != nil {
		return err
	}
	u.found = up.Version
	u.turn.Over()
	u.show(func(x *view.Updates) { x.Ready, x.Failed = true, false })
	go u.wait()
	return nil
}

// Update is the user's word: both, and now.
func (u *updates) Update() {
	if u.a.m.Updates.Peek().Busy {
		return
	}
	u.a.m.Updates.Update(func(x view.Updates) view.Updates { x.Busy, x.Failed = true, false; return x })
	go func() {
		both := make(chan error, 2)
		go func() { both <- u.look(true, true) }()
		go func() { both <- u.a.link.Update(context.Background()) }()
		err := errors.Join(<-both, <-both)
		if err != nil {
			log.Println("update:", err)
		}
		u.show(func(x *view.Updates) { x.Busy, x.Failed = false, err != nil })
	}()
}

func (u *updates) SetAuto(on bool) {
	if err := u.choice.Set(on); err != nil {
		log.Println("update:", err)
		u.a.m.Fail(err)
	}
	u.follow()
	if on {
		u.soon()
	}
}

// Brew is the user's word to leave the updates to Homebrew.
func (u *updates) Brew() {
	if u.a.m.Updates.Peek().Brewing {
		return
	}
	u.a.m.Updates.Update(func(x view.Updates) view.Updates { x.Brewing, x.Unbrewed = true, false; return x })
	go func() {
		err := u.a.link.Brew(context.Background())
		can := u.a.link.CanBrew()
		if err != nil {
			log.Println("update:", err)
		}
		u.show(func(x *view.Updates) { x.Brewing, x.Brew, x.Unbrewed = false, can, err != nil })
	}()
}

// follow shows the choice, which the command may have changed.
func (u *updates) follow() {
	on := u.choice.On()
	if u.a.m.Updates.Peek().Auto != on {
		u.a.m.Updates.Update(func(x view.Updates) view.Updates { x.Auto = on; return x })
	}
}

func (u *updates) Restart() {
	log.Println("update: starting the new version, as asked")
	mygo.App.Relaunch(renewArgs(u.a.m.Page(), backFront)...)
}

// wait starts the installed version in a moment when nobody uses the app.
func (u *updates) wait() {
	for range time.Tick(30 * time.Second) {
		mygo.RunOnMain(func() {
			a := u.a
			if a.win.IsFocused() {
				u.left = time.Time{}
			} else if u.left.IsZero() {
				u.left = time.Now()
			}
			now := inUse{window: a.win.IsVisible(), panel: a.panel != nil, unsaved: a.m.Unsaved(), away: mygo.Power.IdleTime()}
			if a.ui != nil {
				now.unsaved = now.unsaved || a.ui.FocusInOverlay()
				now.typing = a.ui.FocusTakesText()
			}
			if !u.left.IsZero() {
				now.behind = time.Since(u.left)
			}
			if a.host != nil {
				now.pairing = a.host.Status().Asking != nil
			}
			if now.mayRenew() {
				log.Println("update: starting the new version")
				back := backClosed
				if now.window {
					back = backOpen
				}
				mygo.App.Relaunch(renewArgs(a.m.Page(), back)...)
			}
		})
	}
}

// keepIn makes the directory for the app's settings, which mygo does only for
// one it chose itself. first: the app was never here before.
func keepIn(dir string) (first bool, err error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return false, err
	}
	for _, f := range []string{"version", "updater.json"} {
		if _, err := os.Stat(filepath.Join(dir, f)); !errors.Is(err, fs.ErrNotExist) {
			return false, nil
		}
	}
	return true, nil
}

// byVersion makes a check take the highest version. Without it mygo takes the
// first release that GitHub lists, and GitHub sorts those of one day by the
// text of their tags: 0.8.0 before 0.15.0. This also offers prereleases, which
// this app has only as a mark on old versions that stood in the way.
func byVersion() { mygo.Updater.SetPrereleases(true) }
