package main

import (
	"context"
	"log"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/internal/planner"
	"github.com/leeguooooo/shikigami/app/view"
)

// permits lets the settings show what macOS allows the app, and ask for it.
func (a *app) permits() {
	with := func(wait time.Duration, do func(context.Context, planner.Permits) error) {
		ctx, cancel := context.WithTimeout(context.Background(), wait)
		defer cancel()
		p, err := planner.NewPermits()
		if err == nil {
			err = do(ctx, p)
		}
		if err != nil {
			log.Println("permissions:", err)
		}
	}
	a.m.LookPermits = func() {
		go with(10*time.Second, func(ctx context.Context, p planner.Permits) error {
			x, err := p.Look(ctx)
			if err != nil {
				return err
			}
			mygo.RunOnMain(func() {
				a.m.Permitted(map[string]string{
					view.Calendar: string(x.Calendar), view.Reminders: string(x.Reminders),
					view.Notices: string(x.Notices), view.Terminals: string(x.Terminals),
				})
			})
			return nil
		})
	}
	a.m.Allow = func(what string) {
		if a.m.Permits.Peek()[what] == string(planner.Denied) {
			// It does not ask twice.
			at := map[string]string{view.Calendar: privacySettings + "Calendars", view.Reminders: privacySettings + "Reminders", view.Notices: noticeSettings(), view.Terminals: privacySettings + "Automation"}[what]
			if err := mygo.Shell.OpenExternal(at); err != nil {
				log.Println("permissions:", err)
			}
			return
		}
		if what == view.Calendar || what == view.Reminders {
			a.m.AskCalendar() // for both
			return
		}
		go func() {
			with(2*time.Minute, func(ctx context.Context, p planner.Permits) error {
				if what == view.Notices {
					return p.AskNotices(ctx)
				}
				return p.AskTerminals(ctx)
			})
			mygo.RunOnMain(a.m.LookPermits)
		}()
	}
}
