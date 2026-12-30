package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/netproxy"
	"github.com/egoist/mygo/plugins/updater"

	"github.com/leeguooooo/shikigami/app/keep"
	"github.com/leeguooooo/shikigami/app/view"
	"github.com/leeguooooo/shikigami/app/words"
)

// The app stays in the menu bar for weeks, and a new version that is
// downloaded runs only when it starts again. The window offers that, and else
// the app starts again by itself while nobody uses it.
const (
	awayClosed = time.Minute
	awayOpen   = 15 * time.Minute
	// awayTyping is for a window that was left in the middle of a text field.
	awayTyping = 2 * time.Hour
	// sayAfter: no quiet moment came for a whole day, so the user is told.
	sayAfter = 24 * time.Hour
	// handsOff is a pause in typing.
	handsOff = 5 * time.Second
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

// maySay tells that the user may be told of a version that is installed for
// that long: not in the middle of something.
func (u inUse) maySay(waited time.Duration) bool {
	return waited >= sayAfter && !u.panel && !u.pairing && !u.unsaved && !u.typing && u.away >= handsOff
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
	rest   *resume

	// looking is held by whoever looks or installs.
	looking sync.Mutex
	found   string    // the version that is installed
	due     time.Time // when the one that was found is installed; zero for none
	left    time.Time
	said    func() // notes that the news were seen; nil once it is done
}

func (a *app) keepCurrent(dir string, first bool) {
	u := &updates{a: a, choice: keep.Auto{Home: a.link.Home(), Old: filepath.Join(dir, "updater.json")}, turn: keep.Turn{File: filepath.Join(dir, "turn.json"), Home: a.link.Home(), Place: keep.Place()}, nudge: make(chan struct{}, 1)}
	a.fresh = u
	cache, err := os.UserCacheDir()
	if err != nil {
		cache = os.TempDir()
	}
	u.rest = newResume(netproxy.Transport().Clone(), filepath.Join(cache, "Shikigami", "update"))
	updater.SetHTTPClient(&http.Client{Transport: u.rest})
	a.m.Updater = u
	noteVersion(filepath.Join(dir, "version"), a.m.AppVersion)
	now := view.Updates{Auto: u.choice.On(), Undone: mygo.Updater.RolledBack()}
	now.Fresh, now.Lines, u.said = unsaid(filepath.Join(dir, "news.json"), a.m.AppVersion, first)
	a.m.Updates.Set(now)
	a.link.Renews = u.choice.On
	go func() {
		if a.link.CanBrew() {
			u.show(func(x *view.Updates) { x.Brew = true })
		}
	}()
	mygo.Power.OnResume(u.soon)
	go u.keep()
}

// noteVersion leaves a mark that the app was here, see keepIn.
func noteVersion(file, now string) {
	if err := os.WriteFile(file, []byte(now+"\n"), 0o644); err != nil {
		log.Println("update:", err)
	}
}

// unsaid is what this version brought and was not said yet: where that stands
// in words.Update.News, and which lines of it. said notes them as seen, for
// good. To somebody who has the app since today all of it is new and nothing
// is said.
func unsaid(file, version string, first bool) (about, lines string, said func()) {
	news := words.For("en").Update
	about = news.About(version)
	seen := []string{}
	if b, err := os.ReadFile(file); err == nil {
		_ = json.Unmarshal(b, &seen)
	}
	var open []string
	for i, x := range news.Items(about) {
		if !slices.Contains(seen, x.Text) {
			open, seen = append(open, strconv.Itoa(i)), append(seen, x.Text)
		}
	}
	if len(open) == 0 {
		return "", "", nil
	}
	said = func() {
		b, err := json.Marshal(seen)
		if err == nil {
			err = os.WriteFile(file, b, 0o644)
		}
		if err != nil {
			log.Println("update:", err)
		}
	}
	if first {
		said()
		return "", "", nil
	}
	return about, strings.Join(open, " "), said
}

// share is how much is loaded in percent, 0 while that cannot be told.
func share(have, all int64) int {
	if all <= 0 {
		return 0
	}
	return int(min(100, have*100/all))
}

// why sorts what went wrong by what the user can do about it: a key of
// words.Update.Why.
func why(err error) string {
	var net net.Error
	switch {
	case errors.Is(err, syscall.ENOSPC):
		return "space"
	case errors.Is(err, fs.ErrPermission), errors.Is(err, syscall.EROFS):
		return "place"
	case errors.As(err, &net), errors.Is(err, context.DeadlineExceeded), errors.Is(err, io.ErrUnexpectedEOF):
		return "net"
	}
	return "other"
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
				u.show(func(x *view.Updates) { x.Failed, x.Asked, x.Why = true, false, why(err) })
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
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour) // on a slow network
	defer cancel()
	up, err := mygo.Updater.Check(ctx)
	if err != nil {
		return err
	}
	now := time.Now()
	u.due = time.Time{}
	if up == nil {
		u.turn.Over()
		u.show(func(x *view.Updates) { x.Found, x.Checked, x.Failed = "", now, false })
		return nil
	}
	u.show(func(x *view.Updates) { x.Found, x.Checked = up.Version, now })
	if !install {
		return nil
	}
	if !asked {
		if due := u.turn.Due(up.Version, now); now.Before(due) && !withdrawn(ctx, releasePage+u.a.m.AppVersion) {
			u.due = due
			u.show(func(x *view.Updates) { x.Failed = false })
			return nil
		}
	}
	last := 0
	if err := u.rest.install(ctx, func() error {
		return up.Install(ctx, func(have, all int64) {
			if now := share(have, all); now != last {
				last = now
				u.show(func(x *view.Updates) { x.Percent = now })
			}
		})
	}); err != nil {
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
	u.a.m.Updates.Update(func(x view.Updates) view.Updates {
		x.Busy, x.Failed, x.Asked, x.Percent, x.Hushed = true, false, true, 0, ""
		return x
	})
	go func() {
		both := make(chan error, 2)
		go func() { both <- u.look(true, true) }()
		go func() { both <- u.a.link.Update(context.Background()) }()
		err := errors.Join(<-both, <-both)
		if err != nil {
			log.Println("update:", err)
		}
		u.show(func(x *view.Updates) {
			x.Busy, x.Failed, x.Percent = false, err != nil, 0
			x.Due = x.Due || x.Ready // whoever asked waits for it
			if err != nil {
				x.Why = why(err)
			}
		})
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
		u.show(func(x *view.Updates) { x.Brewing, x.Brew, x.Brewed, x.Unbrewed = false, can, err == nil, err != nil })
	}()
}

// follow shows the choice, which the command may have changed, and notes that
// the news were in front of the user.
func (u *updates) follow() {
	if u.said != nil && u.a.win != nil && u.a.win.IsFocused() {
		u.said()
		u.said = nil
	}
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
	since := time.Now()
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
			} else if !a.m.Updates.Peek().Due && now.maySay(time.Since(since)) {
				a.m.Updates.Update(func(x view.Updates) view.Updates { x.Due = true; return x })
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
