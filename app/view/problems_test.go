package view

import (
	"errors"
	"image/png"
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

type fakeReports struct {
	now  desk.Problems
	told [][]string
	err  error
}

func (f *fakeReports) say(words ...string) (desk.Problems, error) {
	if len(words) > 0 {
		f.told = append(f.told, words)
	}
	if f.err != nil {
		return desk.Problems{}, f.err
	}
	if len(words) == 2 && words[0] == "mode" {
		f.now.Mode = words[1]
	}
	return f.now, nil
}

func noted() desk.Problems {
	at := time.Now().Add(-time.Hour)
	return desk.Problems{Mode: desk.ProblemsAsk, Drafts: []desk.Problem{
		{ID: "aaaa0001", Title: "party read stops at 50", Body: "Wanted all messages. Read it twice.", At: at, Times: 3, Same: 12},
		{ID: "aaaa0002", Title: "watch says nothing on failure", Body: "No error was shown.", At: at, Times: 1, Private: true},
		{ID: "aaaa0003", Title: "already out", Body: "b", At: at, Times: 1, URL: "https://example.com/1"},
	}}
}

func reportsOn(t *testing.T, page string, x desk.Problems) (*bench, *fakeReports) {
	b, f := within(t, demo.Normal, page), &fakeReports{now: x}
	b.tt = ui.NewTester(b.m.Main, 1080, 5000) // the settings are long
	b.m.Reporter = f.say
	b.m.ReadProblems()
	b.settle()
	return b, f
}

func TestProblemsInSettings(t *testing.T) {
	b, f := reportsOn(t, setProblems, noted())
	w := b.m.T.Problems
	if !b.tt.HasText(w.Waiting(2)) || !b.tt.HasText("party read stops at 50") || !b.tt.HasText(w.About(3, 12)) || !b.tt.HasText(w.Private) {
		t.Fatal("does not show what waits")
	}
	if b.tt.HasText("already out") || b.tt.HasText("Wanted all messages. Read it twice.") {
		t.Error("shows what is out, or a text before it is asked for")
	}
	b.click(w.Look + " party read stops at 50")
	b.settle()
	if !b.tt.HasText("Wanted all messages. Read it twice.") {
		t.Error("the text cannot be read before it goes out")
	}
	b.click(w.SendAll)
	b.settle()
	if !slices.Equal(f.told[len(f.told)-1], []string{"send", "all"}) {
		t.Errorf("told %v", f.told)
	}
	b.click(w.Modes[2])
	b.settle()
	if !slices.Equal(f.told[len(f.told)-1], []string{"mode", desk.ProblemsLocal}) || !b.tt.HasText(w.Subs[2]) || b.tt.HasText(w.SendAll) {
		t.Errorf("told %v", f.told)
	}
}

func TestProblemsOpenInTheBrowser(t *testing.T) {
	b, f := reportsOn(t, setProblems, noted())
	var pages []string
	b.m.Browse = func(p string) error { pages = append(pages, p); return nil }
	f.now.Open = []string{"https://example.com/new"}
	b.click(b.m.T.Problems.Send + " party read stops at 50")
	b.settle()
	if !slices.Equal(f.told[0], []string{"send", "aaaa0001"}) || len(pages) != 1 {
		t.Errorf("told %v, opened %v", f.told, pages)
	}
	b.m.ReadProblems()
	b.settle()
	if len(b.m.Problems.Peek().Open) != 0 {
		t.Error("keeps the pages")
	}
}

func TestProblemsInTheDailyReport(t *testing.T) {
	b, _ := reportsOn(t, pageDaily, noted())
	if !b.tt.HasText(b.m.T.Problems.Daily(2)) {
		t.Error("the daily report does not mention them")
	}
	for _, mode := range []string{desk.ProblemsAuto, desk.ProblemsLocal, ""} {
		x := noted()
		x.Mode = mode
		if b, _ := reportsOn(t, pageDaily, x); b.tt.HasText(b.m.T.Problems.Daily(2)) {
			t.Errorf("mentions them with %q", mode)
		}
	}
}

// What a command or a session changed shows when the page is opened and when the
// window comes to the front, and is not asked for all the time (#650).
func TestReread(t *testing.T) {
	for _, page := range []string{pageSettings, pageDaily} {
		b, f, c := open(t, demo.Normal, pageHome), &fakeReports{now: desk.Problems{Mode: desk.ProblemsAsk}}, &fakeCount{now: desk.Stats{State: desk.StatsOn, Counted: true}}
		b.tt = ui.NewTester(b.m.Main, 1080, 5000)
		asked := 0
		b.m.Reporter = func(words ...string) (desk.Problems, error) { asked++; return f.say(words...) }
		b.m.Counter = c.say
		b.m.Front(true)
		b.settle()
		if asked != 0 {
			t.Error("asks where neither shows")
		}
		b.m.Go(page)
		b.settle()
		if asked != 1 || b.m.Stats.Peek().State != desk.StatsOn {
			t.Errorf("%s: asked %d times on opening the page", page, asked)
		}
		f.now, c.now.State = noted(), desk.StatsOff
		b.m.Front(true)
		b.settle()
		if asked != 1 {
			t.Errorf("%s: asks again at once", page)
		}
		b.m.rereadAt = time.Now().Add(-rereadAfter)
		b.m.Front(false)
		b.m.Front(true)
		b.settle()
		if asked != 2 || b.m.Stats.Peek().State != desk.StatsOff {
			t.Errorf("%s: asked %d times", page, asked)
		}
		if w := b.m.T.Problems; page == pageSettings {
			b.has(w.Waiting(2)) // on the first page already
		} else {
			b.has(w.Daily(2))
		}
	}
}

// An answer from before a click comes after the one of the click.
func TestALateAnswerUndoesNoClick(t *testing.T) {
	b, _ := reportsOn(t, setProblems, noted())
	late := make(chan struct{})
	b.m.Reporter = func(words ...string) (desk.Problems, error) {
		x := noted()
		if len(words) == 0 {
			<-late
			return x, nil
		}
		x.Mode = desk.ProblemsLocal
		return x, nil
	}
	b.m.ReadProblems()
	b.m.tellProblems("mode", desk.ProblemsLocal)
	b.settle()
	close(late)
	b.settle()
	if got := b.m.Problems.Peek().Mode; got != desk.ProblemsLocal {
		t.Errorf("the choice went back to %q", got)
	}
	b.m.Counter = func(word string) (desk.Stats, error) {
		if word == "" {
			<-late
			return desk.Stats{State: desk.StatsOn, Counted: true}, nil
		}
		return desk.Stats{State: desk.StatsOff, Counted: true}, nil
	}
	late = make(chan struct{})
	b.m.ReadStats()
	b.m.tellStats("off", nil)
	b.settle()
	close(late)
	b.settle()
	if got := b.m.Stats.Peek().State; got != desk.StatsOff {
		t.Errorf("the switch went back to %q", got)
	}
}

func TestAnOlderShikigamiHasNoProblems(t *testing.T) {
	b, f := within(t, demo.Normal, setAbout), &fakeReports{err: errors.New("usage")}
	b.m.Reporter = f.say
	b.m.ReadProblems()
	b.settle()
	if b.tt.HasText(b.m.T.Problems.Title) {
		t.Error("shows a setting that does nothing")
	}
}

func TestProblemsInEveryLanguage(t *testing.T) {
	for _, tag := range words.Tags {
		b, _ := reportsOn(t, setProblems, noted())
		b.speak(tag)
		w := b.m.T.Problems
		b.has(w.Title, w.Waiting(2), w.Public, w.SendAll)
		if x := b.foreign(tag); tag != "zh-Hans" && len(x) > 0 {
			t.Errorf("%s: in Chinese: %q", tag, x)
		}
	}
}

func TestProblemShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	for name, x := range map[string]struct{ lang, page string }{"problems-zh": {"zh-Hans", setProblems}, "problems-es": {"es", setProblems}, "problems-daily": {"zh-Hans", pageDaily}} {
		b, _ := reportsOn(t, x.page, noted())
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		if x.page == setProblems {
			b.click(b.m.T.Problems.Look + " party read stops at 50")
		} else {
			b.tt = ui.NewTester(b.m.Main, 1080, 500)
		}
		b.tt.Advance(time.Second)
		f, err := os.Create(filepath.Join(dir, name+".png"))
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
