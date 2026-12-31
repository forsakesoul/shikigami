package demo

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Offer has a request come with the kind of work it is.
func (d *Service) Offer(id string, of desk.Routine) {
	d.mu.Lock()
	d.fill()
	d.s.Asks = slices.Clone(d.s.Asks)
	for i := range d.s.Asks {
		if d.s.Asks[i].ID == id {
			d.s.Asks[i].Same = of
		}
	}
	d.mu.Unlock()
	d.changed()
}

func (d *Service) Share(ctx context.Context, seen desk.Ask, text string, until time.Time) error {
	if err := d.wait(ctx); err != nil {
		return err
	}
	if d.Stranger {
		return desk.ErrNotOwner
	}
	if strings.Contains(text, "删") || strings.Contains(strings.ToLower(text), "delete") {
		return desk.ErrNever
	}
	d.mu.Lock()
	i := slices.IndexFunc(d.s.Asks, func(x desk.Ask) bool {
		return x.ID == seen.ID && x.Same.Text != "" && x.Same.Project == seen.Same.Project && x.Text == seen.Text
	})
	if i < 0 {
		d.mu.Unlock()
		return errGone
	}
	of := d.s.Asks[i].Same
	d.s.Asks = slices.Delete(slices.Clone(d.s.Asks), i, i+1)
	d.s.Allowed = append(slices.Clone(d.s.Allowed), desk.Allowed{Kind: "same", ID: seen.ID, To: of.Project, Text: text, At: d.Now(), Until: until})
	d.mu.Unlock()
	d.changed()
	return nil
}
