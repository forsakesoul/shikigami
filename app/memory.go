package main

import (
	"log"
	"os"
	"path/filepath"
)

// memory shows the page of memory the way it was last chosen: as a map, or as a
// list once there is this file.
func (a *app) memory(dir string) {
	file := filepath.Join(dir, "memory-as-list")
	if _, err := os.Stat(file); err == nil {
		a.m.MemoryList.Set(1)
	}
	a.m.KeepMemoryList = func(list bool) {
		var err error
		if list {
			err = os.WriteFile(file, nil, 0o600)
		} else if err = os.Remove(file); os.IsNotExist(err) {
			err = nil
		}
		if err != nil {
			log.Println("how the memory shows:", err)
		}
	}
}
