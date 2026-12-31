package main

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/view"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestPlaceIsKept(t *testing.T) {
	dir := t.TempDir()
	start := func() *app {
		a := &app{m: view.NewModel(demo.New(demo.Normal, "en"), words.For("en"), func(fn func()) { fn() })}
		a.placed(dir)
		return a
	}
	want := view.IslandPlace{Side: view.Left, Screen: "x", Name: "Studio"}
	if err := start().m.PlaceIsland(want); err != nil {
		t.Fatal(err)
	}
	if got := start().m.IslandAt.Peek(); got != want {
		t.Error(got)
	}
	if err := os.WriteFile(filepath.Join(dir, "island.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := start().m.IslandAt.Peek(); got != (view.IslandPlace{}) {
		t.Error(got)
	}
}
