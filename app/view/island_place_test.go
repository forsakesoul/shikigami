package view

import (
	"errors"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestIslandAtASide(t *testing.T) {
	const screenLeft, screenWide = 1512, 1920
	for _, side := range []Side{Left, Right} {
		b := openIsland(t, demo.Normal, "zh-Hans")
		at := IslandPlace{Side: side}
		b.on(Setting{Bar: 38, Side: side})
		b.at(peek, "something new")
		edges := func(why string, top float32) {
			b.Helper()
			l := ui.Untrack(b.x.parts)
			if len(l) != 1 {
				t.Fatalf("%s %s: %v", side, why, l)
			}
			from := float32(at.WindowLeft(screenLeft, screenWide)) + l[0].X
			gap := from - screenLeft
			if side == Right {
				gap = screenLeft + screenWide - from - l[0].W
			}
			if gap != sideGap || l[0].Y != top {
				t.Errorf("%s %s: %v from the side and %v from the top", side, why, gap, l[0].Y)
			}
		}
		edges("open", 38)
		b.tt.Advance(time.Second)
		b.click(b.m.T.Island.Others(3))
		b.at(full, "a press on what is drawn")
		b.x.over = false
		b.x.rest()
		b.settle()
		b.at(mark, "nobody looks")
		b.tt.Advance(time.Second)
		edges("mark", 38+map[bool]float32{true: 3}[ui.Untrack(b.x.frosted)])
		b.on(Setting{Slim: true, Side: side})
		edges("line", 0)
	}
}

func TestIslandOnOneScreen(t *testing.T) {
	all := []Screen{{"a", "Built-in"}, {"b", "Studio"}}
	for id, want := range map[string]int{"": -1, "a": 0, "b": 1, "gone": -1} {
		if got := (IslandPlace{Screen: id}).On(all); got != want {
			t.Errorf("%q: %d, want %d", id, got, want)
		}
	}
}

func TestPlaceSettings(t *testing.T) {
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageSettings)
		if tag != "zh-Hans" {
			b.m.Speak(words.For(tag))
		}
		w := b.m.T.Notify
		b.settle()
		if b.tt.HasText(w.Place) {
			t.Fatal("offered where there is no island to place")
		}
		b.tt.Close()
		var kept []IslandPlace
		var fails error
		b.m.PlaceIsland = func(p IslandPlace) error { kept = append(kept, p); return fails }
		b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.Decide = desk.OnIsland; s.Notify = &n })
		b.tt = ui.NewTester(b.m.Main, 1080, 9000)
		b.settle()
		b.has(w.Place, w.PlaceSub)
		if b.tt.HasText(w.Screen) {
			t.Error("a choice of one")
		}
		b.click(w.Sides[2])
		b.has(w.PlaceRight)
		if len(kept) != 1 || kept[0].Side != Right {
			t.Fatal(kept)
		}
		fails = errors.New("disk full")
		b.click(w.Sides[1])
		if b.m.IslandAt.Peek().Side != Right {
			t.Error("shows a place that was not kept")
		}
		b.m.Screens.Set([]Screen{{"a", "Studio"}, {"b", "Studio"}})
		b.settle()
		b.has(w.Screen, w.ScreenSub, w.AllScreens)
		if ids, names := b.m.screenNames(); len(ids) != 3 || names["b"] != "Studio 2" {
			t.Error(ids, names)
		}
		b.m.IslandAt.Set(IslandPlace{Screen: "c", Name: "Beamer"})
		b.settle()
		b.has(w.ScreenGone, "Beamer")
		b.m.Screens.Set([]Screen{{"a", "Studio"}})
		b.settle()
		b.has(w.ScreenGone) // it can be taken back
		b.alter(func(s *desk.Snapshot) {
			n := *s.Notify
			n.Decide, n.Fault, n.Steady = desk.Banner, desk.Banner, false
			s.Notify = &n
		})
		if b.tt.HasText(w.Place) {
			t.Error("the island is not in use")
		}
		if u := b.tt.Untracked(); len(u) > 0 {
			t.Errorf("read once and never again: %v", u)
		}
	}
}
