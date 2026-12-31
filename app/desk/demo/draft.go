package demo

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Draft knows "tomorrow at three", with and without the half of the day.
func (d *Service) Draft(ctx context.Context, text string, at time.Time) (x desk.Draft, err error) {
	if err := d.wait(ctx); err != nil {
		return x, err
	}
	return d.drafted(text, at), nil
}

func (d *Service) drafted(text string, at time.Time) desk.Draft {
	if !at.IsZero() {
		return desk.Draft{Title: text, When: desk.When{At: at}}
	}
	y, m, day := d.Now().AddDate(0, 0, 1).Date()
	three := func(h int) time.Time { return time.Date(y, m, day, h, 0, 0, 0, time.Local) }
	if title, ok := strings.CutPrefix(text, "明天下午三点"); ok {
		return desk.Draft{Title: title, When: desk.When{At: three(15)}}
	}
	if title, ok := strings.CutPrefix(text, "明天三点"); ok {
		return desk.Draft{Title: title, Doubt: "half", Either: []time.Time{three(3), three(15)}}
	}
	return desk.Draft{Title: text, Doubt: "time"}
}

// keep adds what the user wrote.
func (d *Service) keep(text string) error {
	var x struct {
		Title, Day string
		At         time.Time
	}
	if err := json.Unmarshal([]byte(text), &x); err != nil || d.s.Dates == nil {
		return errGone
	}
	now := *d.s.Dates
	now.Made = append(append([]desk.Plan{}, now.Made...), desk.Plan{ID: "n" + x.Title, Title: x.Title, Said: d.Now(), When: desk.When{At: x.At, Day: x.Day}})
	d.s.Dates = &now
	return nil
}
