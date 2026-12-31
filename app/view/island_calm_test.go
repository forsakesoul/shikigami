package view

import (
	"fmt"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// calmIsland is one where nothing waits.
func calmIsland(t *testing.T, set Setting) *islandBench {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.alter(func(s *desk.Snapshot) { s.Asks, s.Blocked, s.Awaits, s.Waiting = nil, nil, nil, nil })
	b.settle()
	b.on(set)
	b.x.rest()
	b.tt.Advance(time.Second)
	return b
}

func (b *islandBench) sign(want, why string) {
	b.Helper()
	if got := b.x.sign(); got != want {
		b.Errorf("%s: says %q, want %q", why, got, want)
	}
}

func (b *islandBench) reply(names ...string) {
	b.alter(func(s *desk.Snapshot) {
		p := *s.Pulse
		p.Replied = nil
		for _, n := range names {
			p.Replied = append(p.Replied, desk.Went{Peer: desk.Peer{App: desk.Lark, Name: n}, At: time.Now()})
		}
		s.Pulse = &p
	})
	b.settle()
}

func TestIslandStaysWhileNothingWaits(t *testing.T) {
	b := calmIsland(t, Setting{Bar: 26})
	b.at(mark, "nothing waits")
	if w, h := b.x.size(); b.x.strip() || w != 34 || h != markTall || b.x.drop() != 26+floatGap {
		t.Errorf("%v by %v at %v, want the fox below the menu bar", w, h, b.x.drop())
	}
	b.on(Setting{Slim: true})
	if w, h := b.x.size(); w != 56 || h != 5 || b.x.drop() != 0 {
		t.Errorf("%v by %v at %v over a window that fills the screen", w, h, b.x.drop())
	}
	for name, set := range map[string]Setting{"locked": {Hidden: true}, "film": {Film: true, Notch: [2]float32{200, 38}}, "shared": {Shared: true}} {
		b.on(set)
		b.at(away, name)
	}
	b.on(Setting{Bar: 26})
	b.at(mark, "back")
	b.alter(func(s *desk.Snapshot) { n := *s.Notify; n.Steady = false; s.Notify = &n })
	b.settle()
	b.at(away, "the user does not want it")
}

func TestIslandShowsTroubleAndPause(t *testing.T) {
	b := calmIsland(t, Setting{Bar: 26})
	b.alter(func(s *desk.Snapshot) { s.Paused = true })
	b.settle()
	b.sign("paused", "a pause")
	b.m.fault.Set(desk.Silent)
	b.m.phase.Set(failed)
	b.settle()
	b.at(mark, "no connection")
	b.sign("down", "no connection")
}

func TestIslandTellsRepliesTogether(t *testing.T) {
	b := calmIsland(t, Setting{Notch: [2]float32{200, 38}})
	b.reply("林知夏")
	b.sign("replied", "an answer went out")
	if got := b.x.toldText(); got != "林知夏" {
		t.Errorf("told %q", got)
	}
	b.reply("周屿", "陈默", "林知夏")
	if got := b.x.toldText(); got != "3 人" {
		t.Errorf("told %q, want three together", got)
	}
	b.tt.Advance(toldFor + time.Second)
	b.sign("", "after a moment")
	b.reply("许言")
	b.sign("", "again so soon")
	b.tt.Advance(stillFor)
	b.sign("replied", "a while later")
	b.on(Setting{Shared: true, Notch: [2]float32{200, 38}})
	b.sign("", "others see the screen")
}

func TestIslandShowsThatMoreWait(t *testing.T) {
	b := calmIsland(t, Setting{Bar: 26})
	waits := func(n int) {
		b.alter(func(s *desk.Snapshot) {
			s.Waiting = nil
			for i := range n {
				s.Waiting = append(s.Waiting, desk.Wait{ID: fmt.Sprint(i), Name: "x", App: desk.Lark, From: time.Now()})
			}
		})
		b.settle()
	}
	b.alter(func(s *desk.Snapshot) {
		p := *s.Pulse
		p.Writing = []desk.Peer{{App: desk.Lark, Name: "林知夏"}}
		s.Pulse = &p
	})
	b.settle()
	b.sign("writing", "an answer is written")
	waits(2)
	b.sign("chats", "more wait")
	b.tt.Advance(moreFor + time.Second)
	b.sign("writing", "a moment later")
	waits(1)
	b.sign("writing", "fewer wait")
}

// Each display draws its own mark, and only the one in use says something.
func TestIslandMarksOfTwoDisplays(t *testing.T) {
	b := calmIsland(t, Setting{Notch: [2]float32{200, 38}, Bar: 38})
	side := b.x.Another()
	side.Where = func() Setting { return Setting{Bar: 26, Aside: true} }
	tt := ui.NewTester(side.View, IslandWidth, IslandHeight)
	defer tt.Close()
	side.look()
	if w, h := side.size(); side.stage.Peek() != mark || w != 34 || h != markTall {
		t.Errorf("the other display: stage %d, %v by %v", side.stage.Peek(), w, h)
	}
	if w, h := b.x.size(); w != 200+2*wing || h != 38 {
		t.Errorf("beside the notch: %v by %v", w, h)
	}
	b.reply("林知夏")
	b.sign("replied", "where the user works")
	if side.sign() != "" {
		t.Errorf("the other display says %q", side.sign())
	}
}

func TestIslandAwaitsOnce(t *testing.T) {
	b := calmIsland(t, Setting{Bar: 26})
	said := func(text string) {
		b.alter(func(s *desk.Snapshot) {
			s.Awaits = nil
			if text != "" {
				s.Awaits = []desk.Halted{{ID: "s3", Name: "分页", Text: text, At: time.Now().Add(time.Minute)}}
			}
		})
		b.settle()
	}
	said("选一种分页")
	b.at(peek, "a session waits")
	b.has(b.m.T.Island.Awaits, b.m.T.GoTo, b.m.T.Board.Seen)
	b.tt.Advance(peekFor + time.Second)
	b.at(mark, "nobody looked")
	b.tt.Advance(2 * time.Hour)
	b.at(mark, "no reminder")
	said("")
	said("选一种分页")
	b.at(mark, "the same words again")
	said("要不要删旧接口")
	b.at(peek, "other words")
}

func TestIslandSeesToday(t *testing.T) {
	b := openIsland(t, demo.Normal, "zh-Hans")
	b.x.show(full)
	b.tt.MoveTo(ui.Point{X: IslandWidth / 2, Y: 20})
	b.settle()
	b.click(b.m.T.Island.SeeToday)
	b.has(b.m.T.Island.Today, b.m.T.PauseAll)
	b.click(b.m.T.Island.Decide(len(b.x.now())))
	if b.x.calm() {
		t.Error("does not go back")
	}
}
