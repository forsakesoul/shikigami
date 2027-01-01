package link

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Grants are kept by the app; see desk.Grant.
type Grants interface {
	List() ([]desk.Grant, error)
	Keep(desk.Grant) error
	Drop(ids []string) error
	Change(id string, to func(desk.Grant) desk.Grant) error
}

// tellSites says to the service where sessions may sign in, as tellPasses does.
func (c *Client) tellSites() {
	if c.Grants == nil {
		return
	}
	c.granting.Lock()
	defer c.granting.Unlock()
	list, err := c.Grants.List()
	if err != nil {
		return
	}
	c.mu.Lock()
	p := c.proc
	c.mu.Unlock()
	if p == nil {
		return // the next one is told when it starts
	}
	out := []map[string]any{}
	for _, x := range list {
		g := map[string]any{"id": x.ID, "project": x.Project, "at": x.At.UnixMilli()}
		if x.Site != nil {
			g["site"] = x.Site
		}
		if x.Phone != "" {
			g["phone"] = x.Phone
		}
		if !x.Until.IsZero() {
			g["until"] = x.Until.UnixMilli()
		}
		if !x.Last.IsZero() {
			g["last"] = x.Last.UnixMilli()
		}
		out = append(out, g)
	}
	ctx, cancel := context.WithTimeout(context.Background(), greetWithin)
	defer cancel()
	_, _ = p.call(ctx, map[string]any{"do": "sites", "list": out})
}

// sited is what the service says about them: taken back, or used just now.
func (c *Client) sited(drop []string, used string, when int64) {
	if len(drop) > 0 {
		_ = c.Grants.Drop(drop) // gone for this run also when the keychain does not answer
	}
	if used != "" {
		_ = c.Grants.Change(used, func(g desk.Grant) desk.Grant { g.Last = time.UnixMilli(when); return g })
	}
	c.tellSites()
}

// Enter says yes to signing in to a website, after the user proved that it is
// them. What they saw goes along, as with Share.
func (c *Client) Enter(ctx context.Context, seen desk.Ask, choice string, until time.Time) error {
	if c.Grants == nil {
		return desk.ErrReadOnly
	}
	if c.ProveSite == nil {
		return desk.ErrNotOwner
	}
	if err := c.ProveSite(seen.Site, choice); err != nil {
		return err
	}
	return c.enter(ctx, seen, choice, until, "", "")
}

func (c *Client) enter(ctx context.Context, seen desk.Ask, choice string, until time.Time, phone, key string) error {
	act := map[string]any{"do": desk.AgreeSite, "id": seen.ID, "project": seen.Site.Project, "request": seen.Text, "site": seen.Site.Login, "choice": choice}
	if choice == desk.SiteToday || choice == desk.SiteProject && phone != "" {
		act["until"] = until.UTC().Format(time.RFC3339Nano)
	}
	got, err := c.call(ctx, map[string]any{"do": "act", "act": act})
	if err != nil || choice == desk.SiteOnce {
		return err
	}
	var x desk.Grant
	if err := json.Unmarshal(got.OK, &x); err != nil {
		return err
	}
	if x.ID == "" {
		return errors.New("no answer to a yes")
	}
	x.Phone, x.Pair = phone, key
	if err := c.Grants.Keep(x); err != nil {
		return err
	}
	c.tellSites()
	return nil
}
