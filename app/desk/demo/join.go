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
	if app != desk.Slack {
		return desk.Place{Steps: true, About: words.For(d.lang).Apps.On}, nil
	}
	return desk.Place{Link: "https://api.slack.com/apps", Page: "https://api.slack.com/apps", Live: d.live, Wide: "https://api.slack.com/apps"}, nil
}

// Join takes anything that begins like the key of the field. It goes nowhere.
func (d *Service) Join(ctx context.Context, app desk.App, field, key string) (desk.Joined, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Joined{}, err
	}
	if app != desk.Slack {
		return d.step(app, field, key), nil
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

// step leads through every kind of step there is. It says little: with a real
// app the words come from the service. Any key will do but "wrong".
func (d *Service) step(app desk.App, field, key string) desk.Joined {
	d.mu.Lock()
	x := words.For(d.lang)
	name := x.Net.Apps[string(app)]
	ask := desk.Joined{Next: "key", Text: x.Apps.Join.Safe, Ask: []desk.Blank{{Label: "ID", Like: "[0-9]{2,9}"}, {Label: "Key", Secret: true, Like: "[a-f]{8}"}}, Link: &desk.Link{URL: "https://example.com/", Label: "example.com"}}
	defer d.mu.Unlock()
	d.asked = append(d.asked, field)
	switch field {
	case "start", "again":
		d.scans = 0
		if field == "again" {
			d.scans = 3 // this time it works
		}
		return desk.Joined{Next: "agree", Text: x.Apps.Steps.Title(name)}
	case "agree":
		return desk.Joined{Next: "form", Text: x.Apps.Join.Where, Link: ask.Link}
	case "form":
		return ask
	case "key":
		if strings.HasSuffix(key, "\nwrong") {
			ask.Wrong = x.Failed
			return ask
		}
		return desk.Joined{Next: "wait", Text: x.Loading}
	case "wait":
		return desk.Joined{Next: "scan", Text: name, QR: "https://example.com/0"}
	case "scan":
		if d.scans++; d.scans < 3 {
			return desk.Joined{Next: "scan", Text: name, QR: "https://example.com/1"}
		}
		if d.scans == 3 {
			return desk.Joined{Next: "again", Text: x.Failed}
		}
	case "stop":
		return desk.Joined{}
	}
	d.fill()
	d.connect(app, true)
	go d.changed()
	return desk.Joined{Done: true, Text: x.Apps.On}
}

// Asked is every step that was asked for.
func (d *Service) Asked() []string {
	d.mu.Lock()
	defer d.mu.Unlock()
	return append([]string{}, d.asked...)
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
	if app != desk.Slack {
		text = words.For(d.lang).Apps.Steps.Cut + ": " + words.For(d.lang).Net.Apps[string(app)]
	}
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
