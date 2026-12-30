package keep

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

func TestWaits(t *testing.T) {
	k, path, at := &key{}, filepath.Join(t.TempDir(), "in", "waits"), time.Now()
	w := &Waits{Path: path, Key: k}
	if _, at := w.Load(); !at.IsZero() {
		t.Fatal("something out of nothing")
	}
	w.Save([]desk.Wait{{ID: "c1", Name: "Nora", Text: "Is it done?"}}, at)
	w = &Waits{Path: path, Key: k}
	if list, when := w.Load(); len(list) != 1 || list[0].Text != "Is it done?" || !when.Equal(at) {
		t.Errorf("%+v at %v", list, when)
	}
	if b, err := os.ReadFile(path); err != nil || bytes.Contains(b, []byte("Nora")) {
		t.Errorf("not locked: %v", err)
	}
	w.Clear()
	if _, when := w.Load(); !when.IsZero() || k.b != nil {
		t.Error("not forgotten")
	}
}
