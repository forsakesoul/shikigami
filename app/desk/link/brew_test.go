package link

import (
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"testing"
)

func TestBrew(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("no Homebrew there")
	}
	was := prefixes
	t.Cleanup(func() { prefixes = was })
	root := t.TempDir()
	prefixes = []string{filepath.Join(root, "none"), filepath.Join(root, "brew")}
	put := func(path string) string {
		path = filepath.Join(root, path)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
		return path
	}
	own := put("home/.local/bin/shikigami")
	c := &Client{Locate: func() (Command, error) { return Command{Args: []string{own}}, nil }}
	if c.CanBrew() || brewPrefix() != "" {
		t.Error("there is no Homebrew yet")
	}
	put("brew/bin/brew")
	p := brewPrefix()
	if p != prefixes[1] || !c.CanBrew() || fromBrew(p) || fromBrew("") {
		t.Error(p, c.CanBrew(), fromBrew(p))
	}
	put("brew/Caskroom/shikigami-app/1.0.0/x")
	if !fromBrew(p) {
		t.Error("the app came from Homebrew")
	}
	if cmd := brewInstall(t.Context(), p); !slices.Equal(cmd.Args[1:], []string{"install", "--formula", formula}) {
		t.Error(cmd.Args)
	}
	// Moved: the old place is a link to Homebrew's program.
	keg := put("brew/Cellar/shikigami/0.83.0/bin/shikigami")
	if err := os.Remove(own); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(keg, own); err != nil {
		t.Fatal(err)
	}
	if c.CanBrew() {
		t.Error("Homebrew looks after it already")
	}
}
