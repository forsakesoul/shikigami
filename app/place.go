package main

import (
	"encoding/json"
	"os"
	"path/filepath"

	"github.com/leeguooooo/shikigami/app/internal/screen"
	"github.com/leeguooooo/shikigami/app/view"
)

// placed reads where the user wants the island, and keeps it from now on. With
// an empty dir it lasts as long as the app runs.
func (a *app) placed(dir string) {
	file := filepath.Join(dir, "island.json")
	if dir != "" {
		var at view.IslandPlace
		// One that cannot be read is as good as none: it is in the middle then.
		if b, err := os.ReadFile(file); err == nil && json.Unmarshal(b, &at) == nil {
			a.m.IslandAt.Set(at)
		}
	}
	a.m.PlaceIsland = func(at view.IslandPlace) error {
		if dir != "" {
			b, err := json.Marshal(at)
			if err != nil {
				return err
			}
			if err := os.WriteFile(file+".tmp", append(b, '\n'), 0o644); err != nil {
				return err
			}
			if err := os.Rename(file+".tmp", file); err != nil {
				return err
			}
		}
		a.moved()
		return nil
	}
}

// moved puts the islands where they belong now.
func (a *app) moved() {
	a.m.Screens.Set(screens(screen.Look()))
	for _, x := range a.isles {
		x.Moved()
	}
}

func screens(now screen.State) (all []view.Screen) {
	for _, d := range now.Displays {
		all = append(all, view.Screen{ID: d.ID, Name: d.Name})
	}
	return all
}
