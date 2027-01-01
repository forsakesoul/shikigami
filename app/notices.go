package main

import (
	"context"
	"errors"
	"log"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/link"
)

// Where the user lets the app show notifications.
func noticeSettings() string {
	if runtime.GOOS == "windows" {
		return "ms-settings:notifications"
	}
	return "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=" + identifier
}

// ours is before the IDs of the service's notifications, as the updater shows
// some of its own.
const ours = "oncall:"

const (
	yes = "yes"
	no  = "no"
)

// notices has the app show what the service tells. It must come before Run, to
// hear of the click that started the app.
func (a *app) notices() {
	a.link.Notices = &link.Notices{
		Show: func(n desk.Notice) { mygo.RunOnMain(func() { a.notify(n) }) },
		Take: func(ids []string) {
			mygo.RunOnMain(func() {
				for _, x := range a.isles {
					x.Take(ids)
				}
				for _, id := range ids {
					mygo.NewNotification(mygo.NotificationOptions{ID: ours + id}).Close()
				}
			})
		},
	}
	mygo.App.OnNotificationClick(func(id string) {
		if id, ok := strings.CutPrefix(id, ours); ok {
			if runtime.GOOS == "windows" {
				mygo.RunOnMain(func() {
					if a.m.PreviewRequest(trayRequest(id)) {
						a.open()
						return
					}
					a.follow(id)
				})
				return
			}
			a.follow(id)
		}
	})
	mygo.App.OnNotificationAction(func(id, action string) {
		if id, ok := strings.CutPrefix(id, ours); ok {
			a.answer(id, action)
		}
	})
	a.m.AllowNotices = func() {
		if err := mygo.Shell.OpenExternal(noticeSettings()); err != nil {
			log.Println("notifications:", err)
		}
	}
}

const identifier = "com.leeguooooo.shikigami.app"

func (a *app) notify(n desk.Notice) {
	if a.onIsland(n) {
		return
	}
	if n.Island && slices.ContainsFunc(a.isles, func(x *isle) bool { return x.Film() }) {
		n.List = true // without a word while a film or a talk is on
	}
	if runtime.GOOS == "windows" {
		n = trayNotice(n, a.t.Notify.ViewRequest)
	}
	o := mygo.NotificationOptions{ID: ours + n.ID, Title: n.Title, Body: n.Text, Silent: !n.Sound, Group: n.Group}
	if n.List {
		o.Level = mygo.NotificationPassive
	}
	if n.Image != "" {
		o.Image = a.link.Picture(n.Image)
	}
	if n.Buttons {
		o.Actions = []mygo.NotificationAction{{ID: yes, Title: a.t.Notify.Yes}, {ID: no, Title: a.t.Notify.No}}
	}
	show := mygo.NewNotification(o)
	go func() {
		how := "shown"
		// The first one waits for the user's answer to the system's question.
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		if err := show.ShowContext(ctx); errors.Is(err, mygo.ErrNotificationsDenied) || errors.Is(err, context.DeadlineExceeded) {
			how = "denied" // or its question is still unanswered
		} else if err != nil {
			how = "failed"
			log.Println("notifications:", err)
		}
		a.link.Showed(n.ID, how)
	}()
}

// follow opens what a notification is about.
func (a *app) follow(id string) {
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		to, err := a.link.Opened(ctx, id)
		mygo.RunOnMain(func() {
			if err != nil {
				to = desk.Where{Page: "home"}
			}
			if to.Page == "" {
				return // the chat or the session is in front now
			}
			if to.Day != "" {
				a.m.Day(to.Day)
			}
			a.m.Go(to.Page)
			a.open()
			if to.Ask != "" {
				a.m.Ask(to.Ask)
			}
		})
	}()
}

// answer passes on a button. What is no longer open is shown instead.
func (a *app) answer(id, action string) {
	do := desk.NoticeNo
	switch action {
	case yes:
		do = desk.NoticeYes
	case no:
	default:
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		if _, err := a.link.Do(ctx, desk.Action{Do: do, ID: id}); err != nil {
			mygo.RunOnMain(func() {
				a.m.Go("home")
				a.open()
				a.m.Fail(err)
			})
		}
	}()
}
