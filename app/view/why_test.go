package view

import (
	"cmp"
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The words come first and the reason stands below them.
func TestWhy(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	for _, tag := range []string{"en", "zh-Hans", "ja", "es"} {
		w := words.For(tag)
		b.m.Speak(w)
		var said ui.Toast
		var kept error
		b.m.say, b.m.Wrong = func(x ui.Toast) { said = x }, func(err error) { kept = err }
		for _, x := range []struct {
			err         error
			title, more string
		}{
			{&desk.Failed{Code: "failed", Reason: "disk full"}, w.Failed, "disk full"},
			{&desk.Failed{Code: "failed"}, w.Failed, ""},
			{&desk.Failed{Code: "late", Maybe: true}, w.Maybe, w.Late},
			{&desk.Failed{Code: "lost", Maybe: true}, w.Maybe, w.Lost},
			{&desk.Failed{Code: "failed", Maybe: true, Reason: "timed out"}, w.Maybe, "timed out"},
			{desk.ErrExpired, w.Expired, ""},
			{desk.Far, w.Failed, w.Failures[desk.Far].Title},
			{errors.New("open /Users/somebody/a/b.json: denied"), w.Failed, "open b.json: denied"},
		} {
			kept = nil
			b.m.fail(x.err)
			if said.Title != x.title || said.Description != x.more || said.Type != "error" || kept != x.err {
				t.Errorf("%s, %v: %+v", tag, x.err, said)
			}
		}
	}
}

type folkIs struct {
	desk.Service
	got desk.Folk
}

func (f folkIs) Folk(context.Context, desk.App, string) (desk.Folk, error) { return f.got, nil }

// Whom somebody reports to: nobody of that name, no permission, signed out and
// an error are said each in its own way, and who was found can be chosen.
func TestBossSearch(t *testing.T) {
	look := func(got desk.Folk, q string) *bench {
		b := open(t, demo.Normal, pagePeople)
		b.m.svc = folkIs{b.m.svc, got}
		b.click("林知夏")
		n := b.m.T.Net
		b.click(n.Parts["boss"] + " " + cmp.Or(b.m.owner("p1").Side("p1").Of("boss").Text, n.Add))
		if slices.ContainsFunc(b.tt.Texts(), func(s string) bool { return strings.HasPrefix(s, n.Others) }) {
			b.click(n.Others + "…")
		}
		b.click(n.FindOne)
		b.tt.Type(q)
		b.settleFor(500 * time.Millisecond)
		return b
	}
	lark := func(b *bench) string { return b.m.appName(desk.Lark) }
	b := look(desk.Folk{In: "directory"}, "没有这个人")
	b.has("没找到「没有这个人」")
	for _, at := range b.tt.OwnedWrites() {
		if !strings.Contains(at, "/net.go:") { // the page itself has one
			t.Error(at)
		}
	}
	b = look(desk.Folk{In: "failed", Why: "scope", Say: "missing scope"}, "没有这个人")
	b.has(b.m.T.Seek.Denied(lark(b)))
	b = look(desk.Folk{In: "failed", Why: "signin"}, "没有这个人")
	b.has(b.m.T.Seek.SignedOut(lark(b)))
	b = look(desk.Folk{In: "failed", Why: "failed", Say: "internal error 2200"}, "没有这个人")
	b.has(b.m.T.Seek.Failed(lark(b)), "internal error 2200")
	if dir := os.Getenv("WHY_PICTURES"); dir != "" {
		b.m.fail(&desk.Failed{Code: "late", Maybe: true})
		b.settleFor(600 * time.Millisecond)
		shoot(t, filepath.Join(dir, "boss.png"), b.tt.Image())
	}
	b = look(desk.Folk{In: "directory", Items: []desk.Found{{Key: "ou_new", Name: "顾新来", App: desk.Lark, Team: "设计部"}}}, "顾新来")
	b.has("顾新来", "设计部")
}
