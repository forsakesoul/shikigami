package view

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

type islandBench struct {
	*bench
	x *Island
}

func openIsland(t *testing.T, scene demo.Scene, lang string) *islandBench {
	b := &bench{T: t, d: demo.New(scene, lang), todo: make(chan func(), 64)}
	b.d.Delay = 0
	b.m = NewModel(b.d, words.For(lang), func(fn func()) { b.todo <- fn })
	x := NewIsland(b.m)
	at := time.Now()
	b.tt = ui.NewTesterWith(x.View, IslandWidth, IslandHeight, ui.TesterOptions{Now: time.Date(at.Year(), at.Month(), at.Day(), 12, 0, 0, 0, time.Local)})
	b.m.Start()
	t.Cleanup(func() { b.m.Stop(); b.tt.Close() })
	b.settle()
	return &islandBench{b, x}
}

// on says how things are on the screen from now on.
func (b *islandBench) on(n Setting) {
	b.x.Where = func() Setting { return n }
	b.x.place()
	b.x.look()
	b.settle()
}

func (b *islandBench) at(want stage, why string) {
	b.Helper()
	if got := b.x.stage.Peek(); got != want {
		b.Errorf("%s: stage %d, want %d", why, got, want)
	}
}

func (b *islandBench) ask(id string) bool {
	for _, a := range b.m.snap.Peek().Asks {
		if a.ID == id {
			return true
		}
	}
	return false
}

func TestIslandComesAndStays(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.at(peek, "something new")
	b.tt.Advance(peekFor + time.Second)
	b.at(mark, "nobody looked")
	b.tt.Advance(5 * time.Minute)
	b.at(mark, "still waits")
	b.tt.Advance(5*time.Minute + 5*time.Second)
	b.at(peek, "a reminder")
	b.tt.Advance(time.Hour + 30*time.Second)
	if b.x.times != 2 {
		t.Errorf("%d reminders after an hour, want 2", b.x.times)
	}
	b.tt.Advance(3 * time.Hour)
	b.at(mark, "no third reminder")
}

func TestIslandKeepsStill(t *testing.T) {
	for name, c := range map[string]struct {
		set  Setting
		want stage
	}{
		"locked": {Setting{Hidden: true}, away},
		"film":   {Setting{Film: true}, away},
		"shared": {Setting{Shared: true}, away},
		"notch":  {Setting{Shared: true, Notch: [2]float32{220, 39}}, mark},
	} {
		b := openIsland(t, demo.Normal, "zh-Hans")
		b.on(c.set)
		b.at(c.want, name)
		if b.x.Tell(desk.Notice{ID: "ask:a1", Island: true, Sound: true}) {
			t.Errorf("%s: took a notification", name)
		}
		b.at(c.want, name+", after a notification")
	}
}

func TestIslandAgrees(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.x.show(full)
	b.tt.MoveTo(ui.Point{X: IslandWidth / 2, Y: 20})

	// What cannot be undone takes a second yes, below the whole text.
	b.x.at.Set("ask:a6")
	b.settle()
	b.click(b.m.T.AgreeDots)
	if !b.ask("a6") {
		t.Fatal("agreed at the first click")
	}
	if b.x.sure.Peek() == nil {
		t.Fatal("no second question")
	}
	if b.m.question.Peek() != nil {
		t.Error("the question went to the app's window")
	}
	b.click(b.m.T.Notify.Yes)
	if b.ask("a6") {
		t.Error("the second yes did nothing")
	}
	b.at(full, "goes on to the next")

	// One yes is enough where the service says so.
	b.x.at.Set("ask:a2")
	b.settle()
	b.click(b.m.T.Notify.Yes)
	if b.ask("a2") || b.x.sure.Peek() != nil {
		t.Error("a small thing was not agreed to at once")
	}
}

func TestIslandOnlyIfChosen(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.Decide = desk.Banner; s.Notify = &n })
	b.settle()
	if n := len(b.x.now()); n != 0 {
		t.Errorf("%d on the island after the user chose banners", n)
	}
}

// With a free hand, what cannot be undone is left for the user, and is news.
func TestIslandHasWhatWasLeft(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.alter(func(s *desk.Snapshot) {
		s.Blocked = nil
		s.Asks = []desk.Ask{{ID: "x", From: "对账脚本", Text: "清掉旧数据", Final: "找不回来", Left: true}, {ID: "y", Calm: true, Text: "以后再说"}}
	})
	b.settle()
	if l := b.x.now(); len(l) != 1 || l[0].ask.ID != "x" {
		t.Errorf("%+v", l)
	}
}

// Every display has the mark, and a card comes up only where the user works.
func TestIslandOnTwoDisplays(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.Steady = false; s.Notify = &n })
	b.settle()
	side := b.x.Another()
	aside := true
	side.Where = func() Setting { return Setting{Aside: aside} }
	tt := ui.NewTester(side.View, IslandWidth, IslandHeight)
	defer tt.Close()
	b.at(peek, "where the user works")
	if got := side.stage.Peek(); got != mark {
		t.Errorf("the other display: stage %d, want the mark", got)
	}
	if side.Tell(desk.Notice{ID: "ask:a1", Island: true, Sound: true}) {
		t.Error("took a notification on the display that is not in use")
	}
	aside = false
	side.look()
	if got := side.stage.Peek(); got != mark {
		t.Errorf("the same things came up again after a change of displays: stage %d", got)
	}
	side.show(full)
	b.alter(func(s *desk.Snapshot) { s.Blocked, s.Asks = nil, nil })
	b.settle()
	b.x.look()
	side.look()
	if b.x.stage.Peek() != away || side.stage.Peek() != away {
		t.Errorf("stages %d and %d when nothing waits", b.x.stage.Peek(), side.stage.Peek())
	}
}
