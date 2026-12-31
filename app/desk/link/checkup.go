package link

import (
	"bufio"
	"context"
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

const (
	// checkWithin is for shikigami to look at everything. Each program has a
	// shorter limit of its own there.
	checkWithin = 25 * time.Second
	// sayWithin is for it to say its version, which needs nothing else.
	sayWithin = 8 * time.Second
)

// at is a step as a Checkup has it: only one that says where it stood still.
func at(step string) string {
	if step == "data" || desk.Skippable(desk.App(step)) {
		return step
	}
	return ""
}

func joined(apps []desk.App) string {
	var out []string
	for _, a := range apps {
		out = append(out, string(a))
	}
	return strings.Join(out, ",")
}

// failed remembers how a start went that came to nothing.
func (c *Client) failed(x desk.Checkup) {
	c.mu.Lock()
	c.last = x
	c.mu.Unlock()
}

// skip starts shikigami anew without a chat app, or with it again. It holds
// until this app is closed, and on-call itself knows nothing of it.
func (c *Client) skip(app desk.App, on bool) {
	if !desk.Skippable(app) {
		return
	}
	c.set(func() {
		c.skipped = slices.DeleteFunc(slices.Clone(c.skipped), func(a desk.App) bool { return a == app })
		if on {
			c.skipped = append(c.skipped, app)
		}
		c.again = true
		if c.snap == nil {
			c.fault = desk.NoFault
		}
	})
	c.Wake()
}

// Checkup finds out why shikigami does not answer: how the last start went, and
// what a process of its own finds, which that start does not hold up. told
// gets all there is so far, each time.
func (c *Client) Checkup(ctx context.Context, told func(desk.Checkup)) {
	c.mu.Lock()
	x := c.last
	c.mu.Unlock()
	add := func(f desk.CheckedItem) {
		x.Found = append(slices.Clip(x.Found), f)
		told(x)
	}
	told(x)
	how, err := c.Locate()
	if err != nil {
		return
	}
	short, stop := context.WithTimeout(ctx, sayWithin)
	defer stop()
	said, err := how.command(short, "--version").Output()
	if err != nil {
		add(desk.CheckedItem{What: "program", State: "bad"})
		return
	}
	add(desk.CheckedItem{What: "program", Name: version(string(said)), State: "ok"})

	ctx, cancel := context.WithTimeout(ctx, checkWithin)
	defer cancel()
	cmd := how.command(ctx, "_checkup")
	out, err := cmd.StdoutPipe()
	if err != nil || cmd.Start() != nil {
		return
	}
	began, data := false, false
	for lines := bufio.NewScanner(out); lines.Scan(); {
		var f desk.CheckedItem
		if json.Unmarshal(lines.Bytes(), &f) != nil || f.State == "" {
			continue
		}
		began = true
		if f.What == "data" {
			data = true
			continue // only worth a line when it cannot be read
		}
		add(f)
	}
	_ = cmd.Wait()
	if began && !data {
		add(desk.CheckedItem{What: "data", State: "mute"})
	}
}

// version is the number in what shikigami says of itself. Anything else is
// not passed on.
func version(said string) string {
	v, _ := strings.CutPrefix(strings.TrimSpace(said), "shikigami ")
	if v == "" || len(v) > 20 || strings.Trim(v, "0123456789.") != "" {
		return ""
	}
	return v
}
