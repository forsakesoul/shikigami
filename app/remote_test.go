package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/leeguooooo/shikigami/app/pair"
)

func TestRecord(t *testing.T) {
	r := &record{path: filepath.Join(t.TempDir(), "a", "macs.jsonl")}
	r.add(pair.Phone{Key: "k", Name: "Studio", Mac: true}, "pause")
	b, err := os.ReadFile(r.path)
	if err != nil || !strings.Contains(string(b), `"mac":"Studio","key":"k","what":"pause"`) {
		t.Errorf("%s, %v", b, err)
	}
	// Windows has no such modes.
	if x, _ := os.Stat(r.path); runtime.GOOS != "windows" && x.Mode().Perm() != 0o600 {
		t.Error(x.Mode())
	}
	if err := os.Truncate(r.path, recordMax+1); err != nil {
		t.Fatal(err)
	}
	r.add(pair.Phone{}, "resume")
	if x, _ := os.Stat(r.path); x.Size() > 1000 {
		t.Error("grows without end")
	}
}
