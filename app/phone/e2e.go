//go:build e2e

package main

import (
	"context"
	"os"
	"strings"
	"time"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	// Lets a test drive the app from outside; see docs/plugins/automation.md
	// of mygo.
	_ "github.com/egoist/mygo/plugins/automation"

	"github.com/leeguooooo/shikigami/app/view"
)

func init() {
	// Nor is anybody talking to it: these sentences, with | between them, are
	// what it hears, one after each answer.
	if said := os.Getenv("SHIKIGAMI_HEAR"); said != "" {
		hear = func() view.Ear { return &script{left: strings.Split(said, "|")} }
	}
	// The simulator has no camera: this is what it would see.
	link := os.Getenv("SHIKIGAMI_LINK")
	if link == "" {
		return
	}
	scan = func(_ *mygo.Window, found func(string)) (show, stop func(), err error) {
		timer := time.AfterFunc(3*time.Second, func() { mygo.RunOnMain(func() { found(link) }) })
		return func() { ui.Box().Style(s.Grow(1)) }, func() { timer.Stop() }, nil
	}
}

// script stands in for the microphone and the voice. A word comes every 300 ms,
// and reading takes three seconds.
type script struct {
	left []string
	turn int
	told func(view.Heard)
	run  int
}

func (e *script) after(d time.Duration, fn func()) {
	run := e.run
	time.AfterFunc(d, func() {
		mygo.RunOnMain(func() {
			if e.run == run && e.told != nil {
				fn()
			}
		})
	})
}

func (e *script) Look(context.Context, string) (view.Hearing, error) {
	return view.Hearing{How: "phone", Voices: []view.Speaker{{ID: "1", Name: "Test"}}}, nil
}
func (e *script) Fetch(context.Context, string) error { return nil }
func (e *script) Listen(_ string, _ bool, _ []string, told func(view.Heard)) {
	e.told = told
	e.next()
}

func (e *script) next() {
	e.run++
	if len(e.left) == 0 {
		return
	}
	said := []rune(e.left[0])
	e.left = e.left[1:]
	for i := range said {
		e.after(time.Second+time.Duration(i)*300*time.Millisecond, func() { e.told(view.Heard{Turn: e.turn, Text: string(said[:i+1])}) })
	}
}

func (e *script) Fresh(turn int)   { e.turn = turn }
func (e *script) Hush()            {}
func (e *script) Settings()        {}
func (e *script) Stop(view.Speech) { e.told = nil }
func (e *script) Say(x view.Speech) {
	e.after(3*time.Second, func() {
		e.told(view.Heard{Said: x.N})
		e.after(time.Second, e.next)
	})
}
