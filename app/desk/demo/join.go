package demo

import (
	"cmp"
	"context"
	"slices"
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
	x := words.For(d.lang)
	p := desk.Place{Live: true, About: x.Apps.On}
	if app == desk.Slack {
		p.More = &desk.Choice{Label: x.Apps.SlackOn, Next: "wide"}
	}
	return p, nil
}

func (d *Service) Join(ctx context.Context, app desk.App, field, key string) (desk.Joined, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Joined{}, err
	}
	return d.step(app, field, key), nil
}

// step leads through every kind of step there is. It says little: with a real
// app the words come from the service. Any key will do but "wrong".
func (d *Service) step(app desk.App, field, key string) desk.Joined {
	d.mu.Lock()
	x := words.For(d.lang)
	name := cmp.Or(x.Net.Apps[string(app)], x.Front.Bot)
	ask := desk.Joined{Next: "key", Text: x.Apps.WhoSub, Ask: []desk.Blank{{Label: "ID", Like: "[0-9]{2,9}"}, {Label: "Key", Secret: true, Like: "[a-f]{8}"}}, Link: &desk.Link{URL: "https://example.com/", Label: "example.com"}}
	if app == desk.Slack { // it is sent off with a command, and can be done another way
		ask.Link.Copy, ask.Also = "/example 1", &desk.Choice{Label: x.Apps.See, Next: "start"}
	}
	defer d.mu.Unlock()
	d.asked = append(d.asked, field)
	if app == desk.MailApp && field == "start" {
		return desk.Joined{Next: "done", Text: x.Round.JoinSub, Ask: []desk.Blank{{Label: x.Net.Apps["mail"]}}, Pick: []desk.Choice{{Label: "work@example.com\nMail", Next: "work@example.com"}}}
	}
	if app == desk.MailApp && field == "done" {
		d.fill()
		if r := d.s.Mail.Round; !slices.Contains(r.Boxes, key) {
			r.Boxes = append(slices.Clone(r.Boxes), key)
		}
		go d.changed()
		return desk.Joined{Done: true, Text: x.Apps.On}
	}
	switch field {
	case "start", "again", "wide", "calendar", "calendar-write":
		d.scans = 0
		if field == "again" {
			d.scans = 3 // this time it works
		}
		return desk.Joined{Next: "agree", Text: x.Apps.Steps.Title(name)}
	case "agree":
		return desk.Joined{Next: "form", Text: x.Apps.Who, Link: ask.Link}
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
	d.connect(app, false)
	text := words.For(d.lang).Apps.Steps.Cut + ": " + cmp.Or(words.For(d.lang).Net.Apps[string(app)], words.For(d.lang).Front.Bot)
	d.mu.Unlock()
	d.changed()
	return desk.Joined{Done: true, Text: text}, nil
}

func (d *Service) connect(app desk.App, on bool) {
	if app == desk.FrontBot {
		if d.s.Front = offFront(); on {
			d.s.Front = Fronted(d.Now())
		}
		return
	}
	if app == desk.Lark && on && d.s.Fault == desk.LarkOffline {
		d.s.Fault = desk.NoFault
	}
	apps := append([]desk.Connection{}, d.s.Apps...)
	for i := range apps {
		if apps[i].App == app {
			apps[i].Connected, apps[i].State = on, map[bool]string{true: "ready", false: "missing"}[on]
		}
	}
	d.s.Apps = apps
}
