package view

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// From an app that was just opened to being on call, and back a step.
func TestFirstUse(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	w := b.m.T.First
	b.has(w.Title, w.ServiceHere, w.Quiet)
	b.click(w.Start)
	b.settle()
	b.has(b.m.T.Extras.Title, b.m.T.Extras.Size(55))
	b.click(w.Skip)
	b.settle()
	b.has(w.Which)
	next := func() { b.click(w.Next); b.settle() }
	next()
	b.has(w.Which) // nothing is connected yet
	b.click(b.m.T.Apps.Connect + " " + b.m.T.Net.Apps["lark"])
	b.settle()
	if j := b.m.steps.Peek(); j == nil || j.app != desk.Lark {
		t.Fatal("no window leads through it")
	}
	b.m.steps.Set(nil)
	b.m.Do(desk.Action{Do: desk.Connect, App: desk.Lark})
	b.settle()
	next()
	b.has(w.AI, w.AISafe)
	next()
	b.has(w.Chats, w.DraftSub)
	if !b.m.snap.Peek().Trial {
		t.Error("does not begin with drafts")
	}
	b.click(w.Back)
	b.settle()
	b.has(w.AI)
	next()
	b.click(w.Finish)
	b.settle()
	b.has(w.Done, w.DoneNone)
	b.click(w.Open)
	b.settle()
	b.has(b.m.T.Trying)
}

// Who asks for WeChat is told of the risk, and the way there opens only after a
// tick that nobody set for them. Who does not ask hears nothing of it.
func TestWeChatRisk(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	w := b.m.T.First
	b.click(w.Start)
	b.settle()
	b.click(w.Skip)
	b.settle()
	if b.tt.HasText(w.Risk) || b.tt.HasText(w.Needs) {
		t.Error("told without being asked")
	}
	way := w.Install + " " + b.m.T.Net.Apps["wechat"]
	connected := func() bool { return b.m.snap.Peek().Apps[1].Connected }
	b.click(way)
	b.settle()
	b.has(w.Needs, w.Risk)
	if x, ok := b.tt.AccessNamed(way); !ok || !x.Disabled || connected() {
		t.Error("goes on without the tick")
	}
	b.click(w.RiskYes)
	b.settle()
	b.click(way)
	b.settle()
	if !connected() {
		t.Error("does not go on")
	}
}

// The activation code takes up to a day. Meanwhile the rest can be set up, and
// nothing says that it is ready.
func TestWeChatWaits(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	w := b.m.T.First
	b.click(w.Start)
	b.settle()
	b.click(w.Skip)
	b.settle()
	b.alter(func(s *desk.Snapshot) {
		s.Apps = []desk.Connection{{App: desk.Lark, State: "missing"}, {App: desk.WeChat, State: "unclear"}}
	})
	b.settle()
	b.has(w.Meanwhile, b.m.T.Apps.WeChatUnset)
	b.click(w.Next)
	b.settle()
	b.has(w.AI)
	b.click(w.Next)
	b.settle()
	b.has(w.Chats, w.Waits)
	if b.tt.HasText(w.DraftSub) {
		t.Error("offers chats of no app")
	}
	b.click(w.Finish)
	b.settle()
	b.has(w.NotYet, w.Waits)
	for _, no := range []string{w.Done, w.DoneNone, w.Here} {
		if b.tt.HasText(no) {
			t.Errorf("says %q", no)
		}
	}
	b.alter(func(s *desk.Snapshot) { s.Apps[1].Connected, s.Apps[1].State, s.WeChatReady = true, "ready", true })
	b.settle()
	b.has(w.Done, w.Here, w.HereWeChat)
}

// What WeChat cannot do is said before a chat there is taken on, and only there.
func TestWeChatLimits(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	w := b.m.T
	about := w.Ask[desk.Cover].Body(desk.WeChat)
	for _, x := range []struct {
		app   desk.App
		scope desk.Scope
		want  string
	}{
		{desk.WeChat, desk.Person, about + w.Space + w.First.WeChatLimits},
		{desk.WeChat, desk.Group, about + w.Space + w.First.WeChatGroup + w.Space + w.First.WeChatLimits},
		{desk.Lark, desk.Group, about},
	} {
		b.m.question.Set(&desk.Question{ID: "q", Action: desk.Action{Do: desk.Cover, App: x.app, Name: "x", Scope: x.scope}})
		b.settle()
		b.has(x.want)
		b.m.question.Set(nil)
		b.settle()
	}
}

// While only drafts are written, nothing says that replies go out.
func TestCoverOnTrial(t *testing.T) {
	b := open(t, demo.Trial, pageChats)
	b.choose("苏木", b.m.T.Cover)
	b.has(b.m.T.First.AskTrial)
	if x := b.m.T.Ask[desk.Cover].Body(desk.Lark); b.tt.HasText(x) {
		t.Errorf("says %q", x)
	}
}

// Nobody else sees any of it.
func TestNoFirstUse(t *testing.T) {
	for _, scene := range []demo.Scene{demo.Normal, demo.NoLark, demo.Empty, demo.Trial} {
		b := open(t, scene, pageHome)
		if b.tt.HasText(b.m.T.First.Steps[1]) || b.tt.HasText(b.m.T.First.Title) {
			t.Errorf("%s shows the first use", scene)
		}
	}
}

type noNetwork struct{ desk.Service }

func (n noNetwork) Do(ctx context.Context, a desk.Action) (*desk.Question, error) {
	if a.Do == desk.Begin {
		return nil, errors.New("curl: (6) Could not resolve host")
	}
	return n.Service.Do(ctx, a)
}

// What failed is said on the page, and Start is there again.
func TestBeginFails(t *testing.T) {
	b := open(t, demo.Fresh, pageHome)
	b.m.svc = noNetwork{b.m.svc}
	w := b.m.T.First
	b.click(w.Start)
	b.settle()
	b.has(w.Failed+" · "+w.FailedSub, w.Details, w.Anytime)
	b.click(w.Start)
}

// SHOTS=dir draws the first use.
func TestFirstShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range words.Tags {
		for _, dark := range []bool{false, true} {
			if dark && tag != "zh-Hans" {
				continue
			}
			b := open(t, demo.Fresh, pageHome)
			b.tt = ui.NewTester(b.m.Main, 1080, 800)
			b.speak(tag)
			b.tt.SetDark(dark)
			w := b.m.T.First
			draw := func(name string) {
				b.settle()
				b.tt.Frame()
				b.tt.Advance(time.Second)
				if dark {
					name += "-dark"
				}
				shoot(t, filepath.Join(dir, "first-"+tag+"-"+name+".png"), b.tt.Image())
			}
			b.m.fault.Set(desk.Missing)
			draw("0-missing")
			b.m.fault.Set(desk.NotSetUp)
			b.settle()
			b.click(w.Start)
			draw("0-extras")
			b.d.Extra("lark-cli", "failed", "download", 0)
			b.d.Extra("rex", "works", "", 42)
			draw("0-extras-works")
			b.d.Extra("rex", "here", "", 0)
			b.d.Extra("lark-cli", "here", "", 0)
			b.settle()
			b.click(w.Next)
			draw("1-app")
			b.click(w.Install + " " + b.m.T.Net.Apps["lark"])
			draw("2-connected")
			for i, name := range []string{"3-ai", "4-chats"} {
				_ = i
				b.click(w.Next)
				draw(name)
			}
			b.click(w.Finish)
			draw("5-done")
		}
	}
}
