package view

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func greeting(t *testing.T) (*bench, func(int) desk.Wait) {
	b := open(t, demo.Normal, pageChats)
	b.d.Greeted()
	b.m.Reload()
	b.waits()
	b.settle()
	return b, func(i int) desk.Wait {
		for _, w := range b.m.snap.Peek().Waiting {
			if w.ID == "greet"+itoa(i) {
				return w
			}
		}
		t.Fatal("no greeting", i)
		return desk.Wait{}
	}
}

// Greetings stand together, drafts are written for those ticked, and one click
// sends what the user made of them.
func TestGreetings(t *testing.T) {
	b, of := greeting(t)
	g, w := b.m.T.Greet, b.m.T.Waits
	b.has(g.Title(4), g.Write(3))
	if b.tt.HasText(of(0).Text) {
		t.Error("they are in the list as well")
	}
	b.click(g.Write(3))
	b.has(g.Mass, g.Unnamed, g.Send(3))
	if of(2).Answer != nil {
		t.Error("a draft for one that was sent to many")
	}
	b.m.answer(of(0).Answer.ID).Set("改过的一句")
	b.click(g.Tick + " " + of(1).Name)
	b.has(g.Send(2))
	b.click(g.Send(2))
	if a := of(0).Answer; a.State != "queued" || a.Text != "改过的一句" {
		t.Errorf("%+v", a)
	}
	if of(1).Answer.State != "draft" {
		t.Error("sent without a tick")
	}
	b.has(g.Soon(2), g.Queued)
	b.alter(func(s *desk.Snapshot) { s.Greetings = &desk.Line{Left: 2, By: time.Now().Add(time.Hour)} })
	b.has(g.Stop)
	if !strings.Contains(strings.Join(b.tt.Texts(), "\n"), g.Left(2, time.Now().Add(time.Hour).Format("15:04"))) {
		t.Errorf("%q", b.tt.Texts())
	}
	b.click(g.Stop)
	if a := of(0).Answer; a.State != "draft" || a.Text != "改过的一句" {
		t.Errorf("%+v", a)
	}
	b.click(w.Skip + " " + of(3).Name)
	b.has(g.Title(3))
}

// Nothing can be sent that the user could not have read.
func TestGreetingsAreReadFirst(t *testing.T) {
	b, of := greeting(t)
	g := b.m.T.Greet
	b.click(g.Write(3))
	b.has(g.Send(3))
	b.click(g.Title(4))
	if b.tt.HasText(g.Send(3)) {
		t.Error("they can be sent unseen")
	}
	b.click(g.Title(4))
	b.m.answer(of(0).Answer.ID).Set("")
	b.settle()
	b.has(g.Send(2))
}

func TestNoGreetings(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.waits()
	if b.tt.HasText(b.m.T.Greet.Title(0)) {
		t.Error("an empty group")
	}
}

func TestGreetingShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("no SHOTS")
	}
	b, of := greeting(t)
	g := b.m.T.Greet
	shoot(t, dir+"/greet-folded.png", b.tt.Image())
	b.click(g.Write(3))
	shoot(t, dir+"/greet-drafts.png", b.tt.Image())
	_ = of
	b.click(g.Send(3))
	shoot(t, dir+"/greet-line.png", b.tt.Image())
}
