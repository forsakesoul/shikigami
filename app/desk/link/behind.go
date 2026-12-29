package link

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Wants is the oldest shikigami that has all that this app shows. An older one
// answers, but pages stay empty or fall back to what they were long ago, so it
// is brought up to date. It is the highest one that CHANGELOG.md needs.
const Wants = "0.71.0"

const (
	renewWithin = 10 * time.Minute
	// renewAgain is the pause before the next try without being asked.
	renewAgain = 6 * time.Hour
)

// older compares versions such as 0.54.0. What is not one is not older.
func older(v, than string) bool {
	a, ok := numbers(v)
	b, fine := numbers(than)
	if !ok || !fine {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return a[i] < b[i]
		}
	}
	return false
}

func numbers(v string) (n [3]int, ok bool) {
	parts := strings.Split(strings.TrimPrefix(v, "v"), ".")
	if len(parts) != 3 {
		return n, false
	}
	for i, p := range parts {
		x, err := strconv.Atoi(p)
		if err != nil {
			return n, false
		}
		n[i] = x
	}
	return n, true
}

// behind says how a snapshot of this version stands, and begins to renew an old
// shikigami when that may happen without asking. c.mu is held.
func (c *Client) behind(version string) desk.Behind {
	if c.Dial != nil || !older(version, Wants) {
		return desk.UpToDate
	}
	if !c.renewing && c.Renews != nil && c.Renews() && time.Since(c.renewed) >= renewAgain {
		c.renewing, c.renewed = true, time.Now()
		go func() { _ = c.fetch(context.Background()) }()
	}
	if c.renewing {
		return desk.Renewing
	}
	return desk.Old
}

// renew is the user's word to do it now.
func (c *Client) renew(ctx context.Context) error {
	c.mu.Lock()
	busy := c.renewing
	c.renewing, c.renewed = true, time.Now()
	c.mu.Unlock()
	if busy {
		return nil
	}
	c.set(func() { c.mark(desk.Renewing) })
	return c.fetch(ctx)
}

// fetch installs the newest release with shikigami's own installer, which also
// moves the services to it, and starts the child from it.
func (c *Client) fetch(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, renewWithin)
	defer cancel()
	how, err := c.Locate()
	if err == nil {
		err = how.command(ctx, "upgrade").Run()
	}
	c.set(func() {
		c.renewing = false
		c.mark(desk.Old) // until the new one says its version
		if err == nil && c.cut != nil {
			c.cut()
		}
	})
	return err
}

// mark puts it on what shows now. c.mu is held.
func (c *Client) mark(b desk.Behind) {
	if c.snap == nil || c.snap.Behind == desk.UpToDate {
		return
	}
	s := *c.snap
	s.Behind = b
	c.snap = &s
}
