package demo

import (
	"context"
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// SignIn has a session want to sign in to a website.
func (d *Service) SignIn(a desk.Ask) {
	d.mu.Lock()
	d.fill()
	d.s.Asks = append([]desk.Ask{a}, d.s.Asks...)
	d.mu.Unlock()
	d.changed()
}

func (d *Service) Enter(ctx context.Context, seen desk.Ask, choice string, until time.Time) error {
	if err := d.wait(ctx); err != nil {
		return err
	}
	if d.Stranger {
		return desk.ErrNotOwner
	}
	if choice != desk.SiteOnce && (seen.Site.Guarded || seen.Site.Project == "") {
		return desk.ErrNever
	}
	d.mu.Lock()
	i := slices.IndexFunc(d.s.Asks, func(x desk.Ask) bool { return x.ID == seen.ID && x.Site == seen.Site && x.Text == seen.Text })
	if i < 0 {
		d.mu.Unlock()
		return errGone
	}
	of := d.s.Asks[i].Site
	d.s.Asks = slices.Delete(slices.Clone(d.s.Asks), i, i+1)
	if choice != desk.SiteOnce {
		x := desk.Allowed{Kind: "site", ID: seen.ID, To: of.Project, At: d.Now()}
		if choice != desk.SiteProject {
			x.Text = of.Host + " · " + of.Name
		}
		if choice == desk.SiteToday {
			x.Until = until
		}
		d.s.Allowed = append(slices.Clone(d.s.Allowed), x)
	}
	d.mu.Unlock()
	d.changed()
	return nil
}
