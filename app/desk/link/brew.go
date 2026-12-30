package link

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const formula = "leeguooooo/tap/shikigami"

// prefixes are where Homebrew lives on a Mac: Apple silicon, Intel. An app
// started from the Finder has no PATH that would say it.
var prefixes = []string{"/opt/homebrew", "/usr/local"}

// brewPrefix is where Homebrew is, "" where there is none.
func brewPrefix() string {
	for _, p := range prefixes {
		if _, err := exec.LookPath(filepath.Join(p, "bin/brew")); err == nil {
			return p
		}
	}
	return ""
}

// fromBrew tells whether Homebrew installed this app.
func fromBrew(prefix string) bool {
	_, err := os.Stat(filepath.Join(prefix, "Caskroom/shikigami-app"))
	return prefix != "" && err == nil
}

// brewFetches is how long a download may take, brewInstalls the rest, which is
// a matter of seconds.
var brewFetches, brewInstalls = 5 * time.Minute, 2 * time.Minute

// brewInstall has Homebrew install the command: this package, and nothing else.
// At times macOS gives no answer to what Homebrew runs in its sandbox, and it
// would stand still for good (#555). Then nothing of it is left.
func brewInstall(ctx context.Context, prefix string) error {
	keg := filepath.Join(prefix, "Cellar/shikigami")
	_, err := os.Stat(keg)
	fresh := os.IsNotExist(err)
	for _, x := range []struct {
		do     string
		within time.Duration
	}{{"fetch", brewFetches}, {"install", brewInstalls}} {
		ctx, cancel := context.WithTimeout(ctx, x.within)
		out, err := brew(ctx, prefix, x.do).CombinedOutput()
		cancel()
		if err == nil {
			continue
		}
		// Without the receipt that comes last it would pass for an installed one.
		if done, _ := filepath.Glob(filepath.Join(keg, "*/INSTALL_RECEIPT.json")); fresh && len(done) == 0 {
			_ = os.RemoveAll(keg)
		}
		return errors.Join(err, errors.New(string(out)))
	}
	return nil
}

func brew(ctx context.Context, prefix, do string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, filepath.Join(prefix, "bin/brew"), do, "--formula", formula)
	cmd.Cancel = func() error { endAll(cmd.Process.Pid); return nil }
	cmd.WaitDelay = 3 * time.Second
	cmd.Env = env("PATH", filepath.Join(prefix, "bin")+":/usr/bin:/bin:/usr/sbin:/sbin", "HOMEBREW_NO_ASK", "1",
		"HOMEBREW_NO_INSTALL_CLEANUP", "1", "HOMEBREW_NO_AUTOREMOVE", "1", "HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK", "1", "HOMEBREW_NO_ENV_HINTS", "1", "GIT_TERMINAL_PROMPT", "0")
	return cmd
}

// endAll ends a process and all that it started. What Homebrew has in its
// sandbox is in a group of its own and would stay.
func endAll(pid int) {
	out, _ := exec.Command("/bin/ps", "-axo", "pid=,ppid=").Output()
	children := map[int][]int{}
	for line := range strings.Lines(string(out)) {
		var id, parent int
		if n, _ := fmt.Sscan(line, &id, &parent); n == 2 {
			children[parent] = append(children[parent], id)
		}
	}
	all := []int{pid}
	for i := 0; i < len(all); i++ {
		all = append(all, children[all[i]]...)
	}
	for _, id := range all {
		if p, err := os.FindProcess(id); err == nil {
			_ = p.Kill()
		}
	}
}

// CanBrew tells whether Homebrew is here and does not look after shikigami yet.
func (c *Client) CanBrew() bool {
	if brewPrefix() == "" {
		return false
	}
	how, err := c.Locate()
	if err != nil || len(how.Args) != 1 { // more than one: run from source
		return false
	}
	at, err := filepath.EvalSymlinks(how.Args[0])
	return err == nil && !strings.Contains(at, "/Cellar/shikigami/")
}

// Brew leaves shikigami and this app to Homebrew from now on. When it fails,
// the shikigami that was there goes on.
func (c *Client) Brew(ctx context.Context) error {
	how, err := c.Locate()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()
	return how.command(ctx, "upgrade", "--brew").Run()
}
