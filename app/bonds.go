package main

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
)

// bonds reads what was connected when the app last knew, and keeps it from now
// on: until shikigami has answered, the pages are those of the last time.
func (a *app) bonds(dir string) {
	file := filepath.Join(dir, "connected.json")
	if b, err := os.ReadFile(file); err == nil {
		// One that cannot be read is as good as none.
		_ = json.Unmarshal(b, &a.m.Bonds)
	}
	a.m.KeepBonds = func(all map[string]bool) {
		b, err := json.Marshal(all)
		if err == nil {
			err = os.WriteFile(file+".tmp", append(b, '\n'), 0o600)
		}
		if err == nil {
			err = os.Rename(file+".tmp", file)
		}
		if err != nil {
			log.Println("what is connected:", err)
		}
	}
}
