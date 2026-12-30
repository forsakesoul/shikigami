package view

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The card is on the overview and with the sessions, and one no takes it away
// from both.
func TestRexOffer(t *testing.T) {
	for _, page := range []string{pageHome, pageSessions} {
		b := open(t, demo.Normal, page)
		w := b.m.T.Extras
		if b.tt.HasText(w.Rex) {
			t.Fatal(page, "shown although Rex is there")
		}
		b.d.WithoutRex(true)
		b.settle()
		b.has(w.Rex, w.GetRex, w.Size(55))
		b.click(w.No + " Rex")
		b.settle()
		if b.tt.HasText(w.Rex) {
			t.Error(page, "still there after a no")
		}
		b.m.Go(map[string]string{pageHome: pageSessions, pageSessions: pageHome}[page])
		b.settle()
		if b.tt.HasText(w.Rex) {
			t.Error("brought up again elsewhere than", page)
		}
	}
}

// It says how far it is, what went wrong, and in the end what comes next.
func TestRexInstalls(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	w := b.m.T.Extras
	b.d.WithoutRex(true)
	b.d.Extra("rex", "works", "", 42)
	b.settle()
	b.has(w.Works + " · " + w.Percent(42))
	b.d.Extra("rex", "failed", "check", 0)
	b.settle()
	b.has(w.Faults["check"])
	b.click(w.Again)
	b.settle()
	b.has(w.RexNow, b.m.rexItem().Next, w.OpenRex)
	b.click(w.Known)
	b.settle()
	if b.tt.HasText(w.RexNow) {
		t.Error("still there")
	}
}

// Where Rex cannot be installed nothing is offered, and an action that needs it
// says why it did not happen.
func TestRexCannot(t *testing.T) {
	b := open(t, demo.Normal, pageSessions)
	b.d.WithoutRex(false)
	b.settle()
	if b.tt.HasText(b.m.T.Extras.Rex) {
		t.Error("offered")
	}
	b.m.Do(desk.Action{Do: desk.OpenSession, ID: "c1"})
	b.settle()
	if b.m.rexFor.Peek() != nil || b.m.words(desk.ErrNoRex) != b.m.T.Extras.Cannot {
		t.Error("offered for an action")
	}
}

// An action that needs Rex waits for it and then happens, also after the user
// did not want to hear of Rex. Closing the window ends that.
func TestRexThenGoesOn(t *testing.T) {
	b := open(t, demo.Normal, pageMail)
	w := b.m.T.Extras
	b.d.WithoutRex(true)
	b.m.Do(desk.Action{Do: desk.NoRex})
	b.settle()
	id := b.m.snap.Peek().Mail.Round.Items[0].ID
	working := func() bool { return b.m.snap.Peek().Mail.Round.Items[0].Working }
	was := working()
	if was {
		t.Skip("the first one is worked on already")
	}
	b.m.work([]string{id})
	b.settle()
	b.has(w.Needs, w.NeedsSub)
	b.click(b.m.T.Cancel)
	b.settle()
	if b.m.rexFor.Peek() != nil || working() {
		t.Fatal("goes on after a cancel")
	}
	b.m.work([]string{id})
	b.settle()
	b.click(w.GetRex)
	b.settle()
	if b.m.rexFor.Peek() != nil || !working() {
		t.Error("what waited for Rex did not happen")
	}
}

// SHOTS=dir draws what is said of Rex.
func TestRexShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageHome)
		b.tt = ui.NewTester(b.m.Main, 1080, 800)
		b.speak(tag)
		draw := func(name string) {
			b.settle()
			b.tt.Frame()
			b.tt.Advance(time.Second)
			f, err := os.Create(filepath.Join(dir, "rex-"+tag+"-"+name+".png"))
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			if err := png.Encode(f, b.tt.Image()); err != nil {
				t.Fatal(err)
			}
		}
		b.d.WithoutRex(true)
		draw("1-home")
		b.m.Go(pageSessions)
		b.d.Extra("rex", "works", "", 42)
		draw("2-sessions")
		b.d.Extra("rex", "missing", "", 0)
		b.m.Do(desk.Action{Do: desk.OpenSession, ID: "c1"})
		draw("3-needs")
		b.m.rexFor.Set(nil)
		b.d.Extra("rex", "here", "", 0)
		draw("4-here")
	}
}
