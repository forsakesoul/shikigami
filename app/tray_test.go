package main

import (
	"testing"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/view"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestPanelOptionsAvoidsPopover(t *testing.T) {
	t.Cleanup(func() { quietly = false })
	quietly = false

	svc := demo.New(demo.Normal, "en")
	tray := &mygo.Tray{}
	a := &app{
		tray: tray,
		m:    view.NewModel(svc, words.For("en"), func(fn func()) { fn() }),
	}

	opts := a.panelOptions()
	if opts.Popover {
		t.Fatal("panelOptions().Popover = true, want false so macOS places the panel under the clicked display's tray copy without activating the app")
	}
	if opts.Tray != tray {
		t.Fatalf("panelOptions().Tray = %p, want %p", opts.Tray, tray)
	}
	if opts.Placement != mygo.PlacementBottom {
		t.Fatalf("panelOptions().Placement = %q, want %q", opts.Placement, mygo.PlacementBottom)
	}
	if opts.Gap <= 0 {
		t.Fatalf("panelOptions().Gap = %d, want > 0", opts.Gap)
	}
	if !opts.FitContent {
		t.Fatal("panelOptions().FitContent = false, want true")
	}
	if !opts.Focusable {
		t.Fatal("panelOptions().Focusable = false, want true when quietly is false")
	}
	if !opts.Shadow || opts.CornerRadius <= 0 {
		t.Fatalf("panelOptions() shadow=%v cornerRadius=%d, want shadow and positive corner radius", opts.Shadow, opts.CornerRadius)
	}
	if opts.Content == nil {
		t.Fatal("panelOptions().Content = nil, want non-nil view")
	}

	quietly = true
	if a.panelOptions().Focusable {
		t.Fatal("panelOptions().Focusable = true, want false when quietly is true")
	}
}
