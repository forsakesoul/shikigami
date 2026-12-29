package link

import (
	"context"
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

// brewInstall has Homebrew install the command: this package, and nothing else.
func brewInstall(ctx context.Context, prefix string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, filepath.Join(prefix, "bin/brew"), "install", "--formula", formula)
	cmd.Env = env("PATH", filepath.Join(prefix, "bin")+":/usr/bin:/bin:/usr/sbin:/sbin", "HOMEBREW_NO_ASK", "1",
		"HOMEBREW_NO_INSTALL_CLEANUP", "1", "HOMEBREW_NO_AUTOREMOVE", "1", "HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK", "1", "HOMEBREW_NO_ENV_HINTS", "1", "GIT_TERMINAL_PROMPT", "0")
	return cmd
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
