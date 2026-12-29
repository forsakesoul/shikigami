package demo

import (
	"context"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

func (d *Service) Where(ctx context.Context, app desk.App) (desk.Place, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Place{}, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	return desk.Place{Link: "https://api.slack.com/apps", Page: "https://api.slack.com/apps", Live: d.live, Wide: "https://api.slack.com/apps"}, nil
}

// Join takes anything that begins like the key of the field. It goes nowhere.
func (d *Service) Join(ctx context.Context, app desk.App, field, key string) (desk.Joined, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Joined{}, err
	}
	d.mu.Lock()
	t := words.For(d.lang).Apps.Join
	if field == "app" && !strings.HasPrefix(key, "xapp-") {
		d.mu.Unlock()
		return desk.Joined{Text: t.WhereApp}, nil
	}
	if field != "app" && !strings.HasPrefix(key, "xoxp-") {
		d.mu.Unlock()
		return desk.Joined{Text: t.Where}, nil
	}
	d.fill()
	d.live = d.live || field == "app"
	d.connect(app, true)
	live := d.live
	d.mu.Unlock()
	d.changed()
	return desk.Joined{Done: true, Live: live}, nil
}

func (d *Service) Part(ctx context.Context, app desk.App) (desk.Joined, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Joined{}, err
	}
	d.mu.Lock()
	d.fill()
	d.live = false
	d.connect(app, false)
	text := words.For(d.lang).Apps.Join.OffTitle
	d.mu.Unlock()
	d.changed()
	return desk.Joined{Done: true, Text: text}, nil
}

func (d *Service) connect(app desk.App, on bool) {
	apps := append([]desk.Connection{}, d.s.Apps...)
	for i := range apps {
		if apps[i].App == app {
			apps[i].Connected, apps[i].State = on, map[bool]string{true: "ready", false: "missing"}[on]
		}
	}
	d.s.Apps = apps
}
