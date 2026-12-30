package link

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Bundled is the shikigami that comes with this app (cli.sh), the zero value
// when none does, as in a development build and on Windows. It only puts itself
// where shikigami always is: on-call must not depend on the app.
type Bundled struct{ Path, Version string }

func bundled() Bundled {
	self, err := os.Executable()
	if err != nil || runtime.GOOS != "darwin" {
		return Bundled{}
	}
	return bundledIn(filepath.Join(filepath.Dir(self), "../Resources/bin"), runtime.GOARCH)
}

func bundledIn(dir, arch string) Bundled {
	if arch == "amd64" {
		arch = "x64" // as releases of the command name it
	}
	path := filepath.Join(dir, "shikigami-"+arch)
	v, err := os.ReadFile(filepath.Join(dir, "version"))
	if err != nil {
		return Bundled{}
	}
	if _, err := exec.LookPath(path); err != nil {
		return Bundled{}
	}
	return Bundled{path, strings.TrimSpace(string(v))}
}

var errNotBundled = errors.New("no shikigami came with this app")

// place installs the bundled shikigami where there is none.
func (c *Client) place(ctx context.Context) error {
	if c.Bundled.Path == "" || fromBrew(brewPrefix()) {
		return errNotBundled // who has the app from Homebrew gets the command there
	}
	return c.placed(ctx, exec.CommandContext(ctx, c.Bundled.Path, "_place"), env())
}

// replace puts it in place of an older one. An error says that nothing was
// changed: that one is not older, or belongs to Homebrew. quietly waits until
// on-call neither writes nor sends.
func (c *Client) replace(ctx context.Context, how Command, quietly bool) error {
	if c.Bundled.Path == "" || len(how.Args) != 1 { // more than one: run from source
		return errNotBundled
	}
	args := []string{"_place", how.Args[0]}
	if quietly {
		args = []string{"_place", "--quietly", how.Args[0]}
	}
	return c.placed(ctx, exec.CommandContext(ctx, c.Bundled.Path, args...), how.Env)
}

func (c *Client) placed(ctx context.Context, cmd *exec.Cmd, env []string) error {
	cmd.Env, cmd.WaitDelay = env, 3*time.Second
	quietly(cmd)
	if out, err := cmd.CombinedOutput(); err != nil {
		return errors.Join(err, errors.New(string(out)))
	}
	return ctx.Err()
}

// first installs the bundled shikigami when the app finds none, once: nobody
// has to press for that. Whoever takes it away while the app runs is asked.
func (c *Client) first(ctx context.Context) bool {
	if c.tried {
		return false
	}
	c.tried = true
	ctx, cancel := context.WithTimeout(ctx, renewWithin)
	defer cancel()
	return c.place(ctx) == nil
}

// catchUp replaces a shikigami that has all this app needs but is older than
// the one that came with it. Nothing is said about it. c.mu is held.
func (c *Client) catchUp(version string) {
	if c.renewing || !desk.Older(version, c.Bundled.Version) || c.Renews == nil || !c.Renews() || time.Since(c.renewed) < renewAgain {
		return
	}
	c.renewing, c.renewed = true, time.Now()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), renewWithin)
		defer cancel()
		how, err := c.Locate()
		if err == nil {
			err = c.replace(ctx, how, true)
		}
		c.set(func() {
			c.renewing = false
			if err == nil && c.cut != nil {
				c.cut()
			}
		})
	}()
}
