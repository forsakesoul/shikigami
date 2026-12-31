package view

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// on opens the day of a question and says what its button is called there.
func (b *bench) on(f desk.Follow) string {
	b.Helper()
	at := askedAt(f)
	b.m.turnTo(func(c *calendar) { c.At, c.Day = at, true })
	b.settle()
	t := b.m.T.Agenda
	title, sub := t.Ask(f.Name)+t.Colon+f.What, f.Every
	switch {
	case f.State == "done":
		title, sub = t.Asked(f.Name), dotted(f.Result, f.Why)
	case f.Halted:
		sub = b.m.T.Follow.Halted
	case f.State != "set":
		sub = b.m.T.Follow.States[f.State]
	}
	return dotted(b.m.T.Dates.Day(at)+" "+at.Format("15:04"), title, dotted(at.Format("15:04"), sub))
}

// A question stands at its time, says more when it is clicked, and goes away
// from there.
func TestAgendaFollow(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Follow
	f, _ := b.followed("lark:1")
	b.click(b.on(f))
	b.has(b.m.T.Agenda.Then)
	b.click(w.Cancel + " " + f.Name)
	if _, there := b.followed("lark:1"); there {
		t.Error("still to be asked")
	}
	// A repeating one has two ways, and the one that ends all of them says so.
	f, _ = b.followed("lark:2")
	b.click(b.on(f))
	b.has(w.Skip, b.m.T.Agenda.NoMore, dotted(f.Every, b.m.T.Agenda.Repeats))
	b.click(w.Skip + " " + f.Name)
	if g, _ := b.followed("lark:2"); !g.Due.Equal(f.Due.AddDate(0, 0, 1)) {
		t.Errorf("due %s, was %s", g.Due, f.Due)
	}
	// How one ended, and one that waits for the user.
	for _, f := range b.m.snap.Peek().Follow {
		switch f.State {
		case "done":
			b.click(b.on(f))
			if b.has(f.Result); b.shown(w.Move + " " + f.Name) {
				t.Error("what is over can be moved")
			}
		case "ask":
			b.click(b.on(f))
			b.click(w.See + " " + f.Name)
			if b.m.page.Peek() != pageHome {
				t.Error("not where the text is")
			}
			b.m.Go(pageDates)
			b.settle()
		}
	}
}

// Dropped on another hour it is asked then, and that can be taken back.
func TestAgendaDrag(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	var said ui.Toast
	b.m.say = func(x ui.Toast) { said = x }
	pull := func(f desk.Follow, hours float32) {
		t.Helper()
		r, ok := b.tt.Find(b.on(f))
		if !ok {
			t.Fatalf("not there: %q", b.tt.Texts())
		}
		at := ui.Point{X: r.X + 20, Y: r.Y + 10}
		b.tt.Drag(at, ui.Point{X: at.X, Y: at.Y + hours*hourHigh})
		b.settle()
	}
	was, _ := b.followed("lark:1")
	pull(was, 2)
	if f, _ := b.followed("lark:1"); !f.Due.Truncate(time.Minute).Equal(was.Due.Add(2 * time.Hour).Truncate(time.Minute)) {
		t.Fatalf("due %s, was %s", f.Due, was.Due)
	}
	if said.OnAction == nil || said.Action != b.m.T.Undo {
		t.Fatalf("cannot be taken back: %+v", said)
	}
	said.OnAction()
	b.settle()
	if f, _ := b.followed("lark:1"); !f.Due.Truncate(time.Minute).Equal(was.Due.Truncate(time.Minute)) {
		t.Errorf("due %s, was %s", f.Due, was.Due)
	}
	// Over a phone that may only look, nothing moves.
	b.m.locked.Set(true)
	b.settle()
	f, _ := b.followed("lark:1")
	pull(f, 2)
	if g, _ := b.followed("lark:1"); !g.Due.Equal(f.Due) {
		t.Error("moved")
	}
}

// Colleagues stand beside the day, one of them beside the week.
func TestAgendaColleagues(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Agenda
	b.click(w.Look)
	who := b.m.agenda.Peek().Got.Circle
	if len(who) != 3 {
		t.Fatalf("%+v", who)
	}
	b.click(w.Show(who[1].Name))
	if b.shown(w.Drop(who[0].Name)) || !b.shown(w.Drop(who[1].Name)) || len(b.m.agenda.Peek().Got.People) != 1 {
		t.Error("not beside the week")
	}
	b.click(w.Drop(who[1].Name))
	if len(b.m.agenda.Peek().Got.People) != 0 {
		t.Error("still there")
	}
	b.m.turnTo(func(c *calendar) { c.Day = true })
	b.settle()
	if len(b.m.agenda.Peek().Got.People) != 3 {
		t.Error("not beside the day")
	}
	b.click(w.Look)
	b.click(w.Drop(who[2].Name))
	if got := b.m.agenda.Peek().Got; len(got.Circle) != 2 || len(got.People) != 2 {
		t.Errorf("%+v", got.Circle)
	}
	// Where no app tells, there is no button for it.
	if open(t, demo.NoLark, pageDates).shown(w.Look) {
		t.Error("offered without a calendar")
	}
}

// In the afternoon it is still the same day (#661).
func TestDaysTo(t *testing.T) {
	monday := time.Date(2026, 12, 28, 0, 0, 0, 0, time.Local)
	for day := range 9 {
		for _, hour := range []int{0, 11, 12, 23} {
			if n := daysTo(monday, monday.AddDate(0, 0, day).Add(time.Duration(hour)*time.Hour)); n != day {
				t.Errorf("day %d at %d: %d", day, hour, n)
			}
		}
	}
}

// The arrows go by weeks or by days, and a day of the week opens.
func TestAgendaTurn(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Agenda
	first, n := b.m.daysNow()
	if n != 7 || first.Weekday() != time.Monday || daysTo(first, time.Now()) > 6 {
		t.Fatal(first, n)
	}
	b.click(w.On)
	if at, _ := b.m.daysNow(); daysTo(first, at) != 7 {
		t.Error(at)
	}
	b.click(b.m.T.Dates.Day(first.AddDate(0, 0, 9)))
	if at, n := b.m.daysNow(); n != 1 || daysTo(first, at) != 9 {
		t.Error(at, n)
	}
	b.click(w.Back)
	if at, _ := b.m.daysNow(); daysTo(first, at) != 8 {
		t.Error(at)
	}
	b.click(w.Today)
	b.click(w.Week)
	if at, n := b.m.daysNow(); n != 7 || !at.Equal(first) {
		t.Error(at, n)
	}
	// A question of another week is still on the page.
	f, _ := b.followed("lark:1")
	b.m.turnTo(func(c *calendar) { c.At = f.Due.AddDate(0, 0, -21) })
	b.settle()
	b.has(w.Else, f.What)
}

// What an older service sends is drawn too, and what is not told is not shown
// as if there were nothing.
func TestAgendaKnownOnly(t *testing.T) {
	b := open(t, demo.Offline, pageDates)
	b.has(b.m.T.Agenda.Why["signin"])
	if b.m.T.Agenda.Because("other") != b.m.T.Agenda.Why["failed"] {
		t.Error("not said")
	}
	// Calendars that Lark does not give out are named, and the rest is there.
	google := b.m.T.Agenda.Unread["google"]
	if b.shown(google) {
		t.Error("said without any")
	}
	some := open(t, demo.Trial, pageDates)
	some.has(google)
	if got := some.m.agenda.Peek().Got; len(got.Events) == 0 {
		t.Errorf("%+v", got)
	}
	at := midnightOf(time.Now())
	p := desk.Agreed{Plan: b.m.dates().Made[2]}
	timed, _ := b.m.laid(midnightOf(p.At), 1, desk.Agenda{})
	if !slices.ContainsFunc(timed, func(x piece) bool { return x.title == p.Title }) {
		t.Errorf("%+v", timed)
	}
	// Over midnight, and too short for a word.
	timed, _ = b.m.laid(at.AddDate(1, 0, 0), 7, desk.Agenda{Plans: []desk.Agreed{}, Events: []desk.Event{
		{Title: "x", From: at.AddDate(1, 0, 0).Add(23 * time.Hour), To: at.AddDate(1, 0, 1).Add(time.Hour)}, {Title: "y", From: at.AddDate(1, 0, 3).Add(9 * time.Hour), To: at.AddDate(1, 0, 3).Add(9*time.Hour + 5*time.Minute)},
	}})
	late := at.AddDate(1, 0, 0).Add(23*time.Hour + 50*time.Minute)
	if x, _ := b.m.laid(at.AddDate(1, 0, 0), 1, desk.Agenda{Plans: []desk.Agreed{}, Events: []desk.Event{{Title: "z", From: late, To: late.Add(5 * time.Minute)}}}); len(x) != 1 || x[0].to != 24 || clockOf(x[0].clock) != "23:50" {
		t.Errorf("%+v", x)
	}
	if len(timed) != 3 || timed[0].to != 24 || timed[1].from != 0 || timed[1].to != 1 || timed[2].to != 9.5 {
		t.Errorf("%+v", timed)
	}
}

// A question or a plan has no end: late in the evening it stays on its own day.
func TestLateStaysOnItsDay(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	day := midnightOf(time.Now())
	late := day.Add(23*time.Hour + 20*time.Minute)
	b.alter(func(x *desk.Snapshot) {
		x.Follow = []desk.Follow{{ID: "lark:late", App: desk.Lark, Name: "Lin", What: "late question", State: "ask", Due: late}}
	})
	b.settle()
	p := desk.Agreed{Plan: b.m.dates().Made[2]}
	p.Title, p.At, p.Day = "late plan", late, ""
	x := desk.Agenda{Plans: []desk.Agreed{p}}
	is := func(p piece) bool {
		return p.title == "late plan" || p.kind != mine && p.follow.What == "late question"
	}
	timed, _ := b.m.laid(day, 1, x)
	if n := len(slices.DeleteFunc(timed, func(p piece) bool { return !is(p) })); n != 2 {
		t.Errorf("%d on their day", n)
	}
	timed, _ = b.m.laid(day.AddDate(0, 0, 1), 1, x)
	if slices.ContainsFunc(timed, is) {
		t.Errorf("on the next day too: %+v", timed)
	}
}

func TestAbreast(t *testing.T) {
	at := func(from, to float32) piece { return piece{from: from, to: to} }
	got := abreastOf([]piece{at(9, 11), at(10, 12), at(11, 12), at(14, 15)}, 1, 2)
	if len(got) != 4 || got[0].lane != 0 || got[1].lane != 1 || got[2].lane != 0 || got[2].of != 2 || got[3].of != 1 {
		t.Errorf("%+v", got)
	}
	got = abreastOf([]piece{at(9, 11), at(9, 10), at(9, 10), at(9.5, 10.5)}, 1, 2)
	if len(got) != 3 || !got[0].squeezed || len(got[2].rest) != 2 || got[2].from != 9 || got[2].to != 10.5 {
		t.Errorf("%+v", got)
	}
	if got = abreastOf([]piece{at(9, 11), at(9, 10), at(9, 10)}, 1, 0); len(got) != 3 || got[2].of != 3 {
		t.Errorf("%+v", got)
	}
	rows := rowsOf([]band{{from: 2, to: 4}, {from: 0, to: 2}, {from: 3, to: 3}})
	if rows[0].row != 0 || rows[1].row != 1 || rows[2].row != 0 {
		t.Errorf("%+v", rows)
	}
}

func TestAgendaShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		scene      demo.Scene
		dark, day  bool
		wide, high float32
	}{
		{"week-zh", "zh-Hans", demo.Normal, false, false, 1180, 860}, {"week-zh-dark", "zh-Hans", demo.Normal, true, false, 1180, 860}, {"day-zh", "zh-Hans", demo.Normal, false, true, 1180, 860}, {"day-zh-dark", "zh-Hans", demo.Normal, true, true, 1180, 860},
		{"week-en", "en", demo.Normal, false, false, 1180, 860}, {"week-ja", "ja", demo.Normal, false, false, 1180, 860}, {"week-es", "es", demo.Normal, false, false, 900, 860}, {"day-es", "es", demo.Normal, false, true, 900, 860},
		{"nolark-zh", "zh-Hans", demo.NoLark, false, false, 1180, 860}, {"empty-zh", "zh-Hans", demo.Empty, false, false, 1180, 860}, {"offline-zh", "zh-Hans", demo.Offline, false, false, 1180, 860}, {"google-zh", "zh-Hans", demo.Trial, false, false, 1180, 860}, {"google-es", "es", demo.Trial, false, false, 900, 860}, {"paused-zh", "zh-Hans", demo.Paused, false, false, 1180, 860}, {"page-zh", "zh-Hans", demo.Normal, false, false, 1180, 2300},
	} {
		b := open(t, x.scene, pageDates)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.agenda.Set(calendar{Day: x.day})
		b.settle()
		b.tt = ui.NewTester(b.m.Main, x.wide, x.high)
		b.tt.SetDark(x.dark)
		b.settle()
		if x.name[:4] == "week" && x.scene == demo.Normal {
			b.m.turnTo(func(c *calendar) { c.With = b.m.agenda.Peek().Got.Circle[0] })
			b.settle()
			for _, f := range b.m.snap.Peek().Follow {
				if name := b.m.words1(f); f.State == "set" && b.shown(name) {
					b.click(name)
					break
				}
			}
		}
		b.tt.Advance(time.Second)
		shoot(t, filepath.Join(dir, x.name+".png"), b.tt.Image())
	}
}

func (b *bench) shown(s string) bool { _, ok := b.tt.Find(s); return ok }

// words1 is what the button of a question says in the days.
func (m *Model) words1(f desk.Follow) string {
	at := askedAt(f)
	sub := f.What
	if f.Every != "" {
		sub = f.Every
	}
	return dotted(m.T.Dates.Day(at)+" "+at.Format("15:04"), m.T.Agenda.Ask(f.Name), sub)
}

// lacking is a Lark that does not give out the calendar until it was asked for.
type lacking struct {
	desk.Service
	why, theirs string
	reads       int
}

func (x *lacking) Agenda(ctx context.Context, a desk.AgendaAsk) (desk.Agenda, error) {
	got, err := x.Service.Agenda(ctx, a)
	x.reads++
	got.Why, got.People = x.why, []desk.Beside{{Named: desk.Named{ID: "p1", Name: "Lin"}, Why: x.theirs}}
	return got, err
}

func TestAgendaPermission(t *testing.T) {
	b := open(t, demo.Normal, pageDates)
	w := b.m.T.Agenda
	x := &lacking{Service: b.m.svc, why: "scope", theirs: "scope"}
	b.m.svc = x
	b.m.readAgenda(nil)
	b.settle()
	b.has(w.Why["scope"], w.Grant)
	b.click(w.Grant)
	if got := b.d.Asked(); len(got) != 1 || got[0] != readCalendar {
		t.Fatal(got)
	}
	// Once they agreed the days are read again.
	n := x.reads
	x.why, x.theirs = "", ""
	b.m.steps.Peek().then()
	b.m.steps.Set(nil)
	b.settle()
	if x.reads == n || b.shown(w.Why["scope"]) || b.shown(w.Grant) {
		t.Error("still says so", x.reads, n)
	}
	// Only when others are busy is out of reach.
	x.theirs = "scope"
	b.m.readAgenda(nil)
	b.settle()
	b.has(w.Unseen["scope"], w.Grant)
	// Signed out: the whole sign-in.
	x.why = "signin"
	b.m.readAgenda(nil)
	b.settle()
	b.has(w.Why["signin"])
	b.click(b.m.T.Apps.SignIn + " " + b.m.T.Net.Apps["lark"])
	if got := b.d.Asked(); got[len(got)-1] != "start" {
		t.Error(got)
	}
}
