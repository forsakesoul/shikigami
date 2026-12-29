package keep

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

// Auto is whether the app and shikigami update themselves: one choice for
// both, in a file that shikigami reads and writes too (src/update-state.ts).
type Auto struct {
	// Home is shikigami's directory.
	Home string
	// Old is where the app up to 0.20 kept its own choice.
	Old string
}

func (a Auto) path() string { return filepath.Join(a.Home, "update.json") }

// On is the choice, or the one made in an old app, or yes.
func (a Auto) On() bool {
	var now struct{ Auto *bool }
	if b, err := os.ReadFile(a.path()); err == nil && json.Unmarshal(b, &now) == nil && now.Auto != nil {
		return *now.Auto
	}
	b, err := os.ReadFile(a.Old)
	if errors.Is(err, fs.ErrNotExist) {
		return true
	}
	var old struct{ AutomaticDownloads bool }
	return err == nil && json.Unmarshal(b, &old) == nil && old.AutomaticDownloads
}

func (a Auto) Set(on bool) error {
	if err := os.MkdirAll(a.Home, 0o700); err != nil {
		return err
	}
	b, err := json.Marshal(map[string]bool{"auto": on})
	if err != nil {
		return err
	}
	next := a.path() + ".app.tmp"
	if err := os.WriteFile(next, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(next, a.path())
}
