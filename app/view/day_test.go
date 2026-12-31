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
)

// onlyAsks is a Mac before 0.96, which gives a phone what will be asked and
// nothing else, or one that does not answer.
type onlyAsks struct {
	desk.Service
	err error
}

func (o onlyAsks) Agenda(context.Context, desk.AgendaAsk) (desk.Agenda, error) {
	return desk.Agenda{Why: "mac", Leaves: []desk.Gone{}, Plans: []desk.Agreed{}}, o.err
}

func phoneDay(t *testing.T, scene demo.Scene) *bench {
	b := phone(t, scene, pageHome, "zh-Hans", Remote{})
	b.tt = ui.NewTester(func() { b.m.Phone(Remote{}) }, 390, 2600)
	b.settle()
	return b
}

// A phone has no page of dates: a day is on the first one, with the buttons
// for a question behind a click.
func TestDayOnPhone(t *testing.T) {
	b := phoneDay(t, demo.Normal)
	f, _ := b.followed("lark:1")
	line := askedAt(f).Format("15:04") + " 问" + f.Name + "：" + f.What
	b.has(b.m.T.Agenda.Else, "问"+f.Name+"："+f.What)
	if b.tt.HasText("不问了 " + f.Name) {
		t.Fatal("buttons before a click")
	}
	b.click(line)
	b.click("不问了 " + f.Name)
	if _, there := b.followed("lark:1"); there {
		t.Error("still to be asked")
	}
}

// On another day, what is asked today is not listed again.
func TestDayTurned(t *testing.T) {
	b := phoneDay(t, demo.Normal)
	today := midnightOf(b.m.now.Peek())
	b.click(b.m.T.Agenda.On)
	b.has(b.m.T.Dates.Day(today.AddDate(0, 0, 1)))
	for _, f := range b.m.snap.Peek().Follow {
		if at := askedAt(f); f.State != "done" && midnightOf(at).Equal(today) && b.tt.HasText("问"+f.Name+"："+f.What) {
			t.Error("today's is there:", f.What)
		}
	}
	b.click(b.m.T.Agenda.Today)
	b.has(b.m.T.Agenda.Today + " · " + b.m.T.Dates.Day(today))
}

// The user's calendar, what was agreed and who is on leave are there too. What
// somebody wrote and in which chat stays on the Mac.
func TestDayHasCalendar(t *testing.T) {
	b := phoneDay(t, demo.Normal)
	seen := map[string]bool{}
	for range 14 {
		x := b.m.agenda.Peek().Got
		for _, e := range x.Events {
			seen["event"] = true
			b.has(e.Title)
			if e.Where != "" || e.By != "" {
				b.click(e.From.Local().Format("15:04") + " " + e.Title)
				b.has(b.m.T.Agenda.Theirs)
				b.click(e.From.Local().Format("15:04") + " " + e.Title)
			}
		}
		for _, l := range x.Leaves {
			seen["leave"] = true
			b.has(b.m.T.Agenda.Away(l.Name))
		}
		for _, p := range x.Plans {
			b.has(p.Title)
			if p.At.IsZero() || p.Quote == "" {
				continue
			}
			seen["plan"] = true
			b.click(p.At.Local().Format("15:04") + " " + p.Title)
			if b.tt.HasText("“" + p.Quote + "”") {
				t.Error("their words are on the phone:", p.Title)
			}
			b.click(p.At.Local().Format("15:04") + " " + p.Title)
		}
		if len(x.People) > 0 {
			t.Error("when colleagues are taken")
		}
		b.click(b.m.T.Agenda.On)
		b.settle()
	}
	if len(seen) != 3 {
		t.Error("only", seen)
	}
}

// A day of which not everything is known is not called free.
func TestDayNotKnown(t *testing.T) {
	for why, err := range map[string]error{"mac": nil, "failed": errors.New("far")} {
		b := phoneDay(t, demo.Empty)
		b.m.svc = onlyAsks{b.m.svc, err}
		b.click(b.m.T.Agenda.On)
		b.settle()
		b.has(b.m.T.Agenda.Because(why))
		if b.tt.HasText(b.m.T.Agenda.Nothing) {
			t.Error(why, "called free")
		}
	}
}

func TestDayShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for name, do := range map[string]func(*bench){
		"day-today": func(*bench) {},
		"day-next":  func(b *bench) { b.click(b.m.T.Agenda.On) },
		"day-asks": func(b *bench) {
			b.m.svc = onlyAsks{b.m.svc, nil}
			b.click(b.m.T.Agenda.On)
		},
		"day-open": func(b *bench) {
			b.click(b.m.T.Agenda.On)
			b.click("09:30 问对账联调：这周的进度发了没")
		},
	} {
		b := phoneDay(t, demo.Normal)
		do(b)
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, name+".png"), b.tt.Image())
	}
}
