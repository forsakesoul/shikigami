package view

import (
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/i18n"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func ahead(days int) string { return time.Now().AddDate(0, 0, days).Format(time.DateOnly) }

// The leaves are on the page also where dates are not looked for. The user sets
// one in a window, reads all of it, and only that makes it hold.
func TestLeaves(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	b.alter(func(x *desk.Snapshot) { x.Dates = nil })
	w := b.m.T.Leaves
	b.has(w.Mine, w.None, w.Others, w.Covered(b.m.covered()))
	if b.tt.HasText(b.m.T.Dates.Switch) {
		t.Error("the switch for dates is there without them")
	}
	b.click(w.Set)
	b.has(w.PickDays, w.UsualSub, deciders(b.m.snap.Peek().Delegates[0]))
	if b.tt.Click(w.Next) == nil && b.m.question.Peek() != nil {
		t.Fatal("goes on without days")
	}
	b.click(w.Quick[1])
	b.has(w.Length(1))
	b.click(w.Next)
	q := b.m.question.Peek()
	if q == nil || q.Action.Do != desk.SetAway || !strings.Contains(q.Detail, w.Marked) {
		t.Fatalf("asked %+v", q)
	}
	if b.m.snap.Peek().Away != nil {
		t.Fatal("holds before the yes")
	}
	b.click(b.m.T.Ask[desk.SetAway].Yes)
	x := b.m.snap.Peek().Away
	if x == nil || x.From != ahead(1) || x.To != ahead(1) || !x.Mark || len(x.Plan) != 0 {
		t.Fatalf("set %+v", x)
	}
	if b.m.leaving.Peek() != nil {
		t.Error("the window is still open")
	}
	b.has(w.Soon, w.MarkFrom(w.Day(dayOf(ahead(1)))), w.StartNow)

	// Changed: it opens with what is set.
	b.click(w.Edit)
	b.click(w.Quick[3])
	b.has(w.Length(7))
	b.click(w.Wait)
	b.click(w.Next)
	b.click(b.m.T.Ask[desk.SetAway].Yes)
	if x = b.m.snap.Peek().Away; x.To != ahead(7) || len(x.Plan) != 1 || len(x.Plan[0].People) != 0 {
		t.Fatalf("changed %+v", x)
	}
	b.click(w.Cancel)
	b.has(w.None, w.Cancelled(""))

	// With nothing covered it says so and leads to the chats; begun, it ends.
	b.alter(func(x *desk.Snapshot) {
		x.Chats, x.All, x.WeChatAll, x.Delegates = nil, false, false, []desk.Delegate{}
		x.Away = &desk.Away{On: true, Days: "x", From: ahead(-1), To: ahead(1)}
	})
	b.has(w.NotCover, b.m.T.Away.End)
	b.click(w.Edit)
	b.has(w.NobodyYet, w.Length(3))
	if l := b.tt.OwnedWrites(); len(l) > 0 {
		t.Error(l)
	}
	b.m.leaving.Set(nil)
	b.settle()
	b.click(w.Choose)
	if b.m.page.Peek() != pageChats {
		t.Error("not at the chats")
	}
}

// Days before today cannot be chosen, and the calendar speaks the language.
func TestLeavePast(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w, r := b.m.T.Leaves, ui.NewSignal(ui.DateRange{})
	calendar := func(since string) {
		b.tt.Close()
		b.tt = ui.NewTester(func() { b.m.daysOf(r, since, func() string { return "" }) }, 400, 500)
		b.tt.SetRegion(i18n.Region{Locale: "zh-Hans-CN", FirstWeekday: time.Monday})
		b.tt.SetLocale("zh-Hans")
		b.settle()
	}
	calendar("")
	r.Set(ui.DateRange{Start: dayOf(ahead(-3)), End: dayOf(ahead(2))})
	b.settle()
	b.has(time.Now().Format("2006年1月"))
	if x := r.Peek(); x.Start.Format(time.DateOnly) != ahead(0) || x.End.Format(time.DateOnly) != ahead(2) {
		t.Errorf("%+v", x)
	}
	r.Set(ui.DateRange{Start: dayOf(ahead(-3)), End: dayOf(ahead(-1))})
	b.settle()
	if !r.Peek().IsZero() {
		t.Error("days that are over")
	}
	b.has(w.Over)
	r.Set(ui.DateRange{Start: dayOf(ahead(-2)), End: dayOf(ahead(2))})
	calendar(ahead(-2))
	r.Set(ui.DateRange{Start: dayOf(ahead(-4)), End: dayOf(ahead(3))})
	b.settle()
	if r.Peek().Start.Format(time.DateOnly) != ahead(-2) {
		t.Error("a leave that has begun lost its first day")
	}
}

// Without Lark nobody can be named, so nothing is offered that does not work.
func TestLeaveAlone(t *testing.T) {
	b := open(t, demo.NoLark, pageDates)
	w := b.m.T.Leaves
	b.click(w.Set)
	b.has(w.AloneSub)
	if b.tt.HasExactText(w.Name) {
		t.Error("offers to name somebody")
	}
	b.click(w.Quick[0])
	b.click(w.Next)
	b.click(b.m.T.Ask[desk.SetAway].Yes)
	b.has(b.m.T.Away.End)
}

// Somebody named before is there when it is changed, and stays named.
func TestLeaveNamed(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w, who := b.m.T.Leaves, b.m.snap.Peek().Contacts[1]
	at := b.m.snap.Peek().AwayWith.Groups[0]
	b.d.Leave(&desk.Away{On: true, Days: "x", From: ahead(0), To: ahead(2), Plan: []desk.AwayRule{
		{Scope: "group", ID: at.ID, Name: at.Name, People: []desk.Decider{{ID: who.ID, Name: who.Name}}, Grave: true}, {Scope: "all"},
	}})
	b.settle()
	b.has(w.Unmarked)
	b.click(w.Edit)
	b.has(w.GraveToo, w.GraveSub)
	b.click(w.Next)
	b.click(b.m.T.Ask[desk.SetAway].Yes)
	x := b.m.snap.Peek().Away
	if len(x.Plan) != 2 || x.Plan[0].ID != at.ID || len(x.Plan[0].People) != 1 || x.Plan[0].People[0].ID != who.ID || !x.Plan[0].Grave || x.Plan[1].Grave || len(x.Plan[1].People) != 0 || x.Mark || x.From != ahead(0) || x.To != ahead(2) {
		t.Fatalf("%+v", x)
	}
}

func TestAbsences(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w, l := b.m.T.Leaves, b.m.snap.Peek().Absent
	if len(l) != 2 {
		t.Fatalf("%+v", l)
	}
	b.has(l[0].Name, l[1].Name)
	b.click(w.Days + " " + l[0].Name)
	b.click(w.Quick[0])
	b.click(w.Save)
	now := b.m.snap.Peek().Absent
	i := slices.IndexFunc(now, func(x desk.Absence) bool { return x.ID == l[0].ID })
	if now[i].To != ahead(0) || now[i].Waits != l[0].Waits {
		t.Fatalf("%+v", now[i])
	}
	b.click(w.IsBack + " " + l[0].Name)
	b.click(w.IsBack + " " + l[1].Name)
	b.has(w.NoOthers)
}

// A length counts days, not hours, also where the clocks change.
func TestLeaveLength(t *testing.T) {
	was := time.Local
	defer func() { time.Local = was }()
	time.Local, _ = time.LoadLocation("Europe/Madrid")
	for _, x := range []struct {
		from, to string
		want     int
	}{{"2026-12-30", "2027-01-02", 4}, {"2027-03-27", "2027-03-29", 3}, {"2027-10-30", "2027-11-01", 3}, {"2027-02-28", "2027-02-28", 1}} {
		if n := length(ui.DateRange{Start: dayOf(x.from), End: dayOf(x.to)}); n != x.want {
			t.Errorf("%s to %s: %d", x.from, x.to, n)
		}
	}
	if d := midnight(time.Date(2026, 12, 30, 23, 30, 0, 0, time.Local), 5).Format(time.DateOnly); d != "2027-01-04" {
		t.Error(d)
	}
}

// SHOTS=dir draws them, to look at.
func TestLeaveShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		b := &bench{T: t, d: demo.New(demo.Normal, lang), todo: make(chan func(), 64)}
		b.d.Delay = 0
		b.m = NewModel(b.d, words.For(lang), func(fn func()) { b.todo <- fn })
		b.m.page.Set(pageDates)
		b.tt = ui.NewTester(b.m.Main, 1080, 760)
		b.tt.SetRegion(i18n.Region{Locale: lang, FirstWeekday: i18n.FirstWeekday(lang)})
		b.tt.SetLocale(lang)
		b.m.Start()
		b.settle()
		save := func(name string) {
			b.settle()
			shoot(t, dir+"/leave-"+lang+"-"+name+".png", b.tt.Image())
		}
		w := b.m.T.Leaves
		save("page")
		b.click(w.Set)
		b.click(w.Quick[3])
		save("usual")
		b.click(w.Name)
		save("window")
		b.click(w.Wait)
		b.click(w.Next)
		save("ask")
		b.click(b.m.T.Ask[desk.SetAway].Yes)
		save("set")
		b.m.absent.Set(&absent{b.m.snap.Peek().Absent[0]})
		save("colleague")
		b.m.Stop()
		b.tt.Close()
	}
}

// The words in front are switched right on the row, and a leave that begins
// later says so and can begin today.
func TestLeaveMarkOnTheRow(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Leaves
	b.d.Leave(&desk.Away{On: true, Days: "x", From: ahead(1), To: ahead(3), Mark: true, Opens: "-", Plain: 2})
	b.settle()
	b.has(w.MarkFrom(w.Day(dayOf(ahead(1)))), w.Bare, w.But(2))
	b.click(w.StartNow)
	x := b.m.snap.Peek().Away
	if x.From != ahead(0) || x.To != ahead(3) || !x.Mark {
		t.Fatalf("started %+v", x)
	}
	b.has(w.Opening(x.Opens), w.Started)
	if b.tt.HasText(w.StartNow) {
		t.Error("can start again")
	}
	b.click(w.Mark)
	if x = b.m.snap.Peek().Away; x.Mark || x.From != ahead(0) {
		t.Fatalf("switched off %+v", x)
	}
	b.has(w.Bare)
	b.m.Go(pageHome)
	b.settle()
	b.has(w.Mark, w.Bare)
	b.click(w.Mark)
	if !b.m.snap.Peek().Away.Mark {
		t.Error("not on again")
	}
	// A service from before this has only the window for it.
	b.d.Leave(&desk.Away{On: true, Days: "x", From: ahead(0), To: ahead(3), Mark: true})
	b.settle()
	if b.has(w.Marked); b.tt.HasText(w.Mark) {
		t.Error("offers a switch that does nothing")
	}
}

// Whoever is only in the directory can be noted, and two of one name are told
// apart by their department.
func TestLeaveFromTheDirectory(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Leaves
	look := func(q string) {
		b.m.absent.Set(&absent{})
		b.settle()
		b.click(w.Person)
		b.tt.Type(q)
		b.settleFor(500 * time.Millisecond)
	}
	look("温以")
	b.has("设计部")
	b.click("温以宁")
	b.click(w.Quick[1])
	b.click(w.Save)
	if !slices.ContainsFunc(b.m.snap.Peek().Absent, func(x desk.Absence) bool { return x.ID == "b1" && x.Name == "温以宁" }) {
		t.Fatalf("%+v", b.m.snap.Peek().Absent)
	}
	look("沈砚")
	b.has("沈砚 (财务部)")
	b.m.absent.Set(nil)
	b.settle()
	look("没有这个人")
	b.has("没找到「没有这个人」", b.m.T.Seek.Chatted, "飞书通讯录")
	if l := b.tt.OwnedWrites(); len(l) > 0 {
		t.Error(l)
	}
}

func TestLeaveDirectoryWithoutLark(t *testing.T) {
	b := open(t, demo.NoLark, pageDates)
	b.m.absent.Set(&absent{})
	b.settle()
	b.click(b.m.T.Leaves.Person)
	b.tt.Type("没有这个人")
	b.settleFor(500 * time.Millisecond)
	if b.tt.HasText(b.m.T.Seek.NoLark) {
		t.Error("names an app that is not connected")
	}
	b.has("没找到「没有这个人」")
}
