package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) extras() map[string]string {
	out := map[string]string{}
	for _, x := range b.m.snap.Peek().Extras.Items {
		out[x.ID] = x.State
	}
	return out
}

// One press installs what is ticked. What carries a risk is not ticked for the
// user, and its terms are a click away.
func TestExtras(t *testing.T) {
	was, opened := openLink, ""
	openLink = func(url string) { opened = url }
	defer func() { openLink = was }()
	b := open(t, demo.Fresh, pageHome)
	w, f := b.m.T.Extras, b.m.T.First
	b.click(f.Start)
	b.settle()
	b.click(w.Terms + " Rex")
	if opened != "https://www.superlogical.com/terms" {
		t.Error(opened)
	}
	b.click(w.Get)
	b.settle()
	if got := b.extras(); got["rex"] != "here" || got["lark-cli"] != "here" || got["wechat-use"] != "missing" {
		t.Fatal(got)
	}
	b.has(w.Here, f.Next)
	b.click("wechat-use")
	b.settle()
	b.click(w.Get)
	b.settle()
	if got := b.extras(); got["wechat-use"] != "here" {
		t.Fatal(got)
	}
}

func TestExtrasUnticked(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	b.click(b.m.T.First.Start)
	b.settle()
	b.click("Rex")
	b.settle()
	b.click(b.m.T.Extras.Get)
	b.settle()
	if got := b.extras(); got["rex"] != "missing" || got["lark-cli"] != "here" {
		t.Fatal(got)
	}
}

// One that failed says why, and the others are not touched by it.
func TestExtraFails(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	w := b.m.T.Extras
	b.click(b.m.T.First.Start)
	b.settle()
	b.d.Extra("rex", "works", "", 42)
	b.settle()
	b.has(w.Goes, w.Percent(42), b.m.T.First.Next)
	b.d.Extra("rex", "failed", "check", 0)
	b.settle()
	b.has(w.Faults["check"])
	b.click(w.Again)
	b.settle()
	if got := b.extras(); got["rex"] != "here" {
		t.Fatal(got)
	}
}

// Later they are on the page of tools; with all of them here nothing shows.
func TestExtrasOnTools(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	b.click(b.m.T.First.Start)
	b.settle()
	b.m.Go(pageTools)
	b.settle()
	w := b.m.T.Extras
	b.has(w.More, "Rex · lark-cli")
	b.click(w.See + " " + w.Title)
	b.settle()
	b.click(w.Get)
	b.settle()
	if got := b.extras(); got["rex"] != "here" {
		t.Fatal(got)
	}
	if b := open(t, demo.Normal, pageTools); b.tt.HasText(w.More) {
		t.Error("shown with nothing missing")
	}
}

func TestExtraWords(t *testing.T) {
	for _, tag := range words.Tags {
		for _, k := range []string{"download", "check", "failed"} {
			if words.For(tag).Extras.Faults[k] == "" {
				t.Error(tag, k)
			}
		}
	}
}
