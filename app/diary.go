package main

import (
	"context"
	"errors"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/internal/planner"
)

// diary lets the page of dates show what is in Calendar on this Mac. The app
// reads it for its own window and hands it to nothing else.
func (a *app) diary() {
	p, err := planner.NewDiary()
	if err != nil {
		log.Println("calendar of this mac:", err)
		return
	}
	look := func() {
		x, err := p.Access()
		if err != nil {
			log.Println("calendar of this mac:", err)
			x = planner.Denied
		}
		mygo.RunOnMain(func() { a.m.MacAccess.Set(string(x)) })
	}
	if dir, err := os.UserConfigDir(); err == nil {
		on := filepath.Join(dir, "Shikigami", "mac-calendar") // there while it is wanted
		_, err := os.Stat(on)
		a.m.MacShown.Set(err == nil)
		a.m.KeepMac = func(want bool) {
			err := os.Remove(on)
			if want {
				err = errors.Join(os.MkdirAll(filepath.Dir(on), 0o700), os.WriteFile(on, nil, 0o600))
			}
			if err != nil && !errors.Is(err, fs.ErrNotExist) {
				log.Println("calendar of this mac:", err)
			}
		}
	}
	a.m.MacEvents = func(ctx context.Context, from, to time.Time) ([]desk.Event, error) {
		ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		got, err := p.Read(ctx, from, to)
		all := make([]desk.Event, 0, len(got))
		for _, e := range got {
			all = append(all, desk.Event{Title: e.Title, Where: e.Where, By: e.By, From: e.From, To: e.To, Day: e.Day, Last: e.Last})
		}
		return all, err
	}
	a.m.AskMac = func() {
		if a.m.MacAccess.Peek() == string(planner.Denied) {
			// It does not ask twice.
			if err := mygo.Shell.OpenExternal(privacySettings + "Calendars"); err != nil {
				log.Println("calendar of this mac:", err)
			}
			return
		}
		go func() {
			if _, err := p.Ask(context.Background()); err != nil {
				log.Println("calendar of this mac:", err)
			}
			look()
			mygo.RunOnMain(a.m.LookPermits)
		}()
	}
	look()
	if a.win != nil {
		a.win.OnFocus(func() { go look() }) // back from the system's settings
	}
}
