package view

import (
	"context"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// only leaves what is named connected: a chat app, "mail", "calendar", "notes",
// "douyin", "wecom" or "front".
func (b *bench) only(names ...string) {
	b.Helper()
	on := func(name string) bool { return slices.Contains(names, name) }
	b.m.MacEvents = func(context.Context, time.Time, time.Time) ([]desk.Event, error) { return nil, nil }
	b.m.MacShown.Set(on("calendar"))
	b.alter(func(x *desk.Snapshot) {
		x.Apps = slices.Clone(x.Apps)
		for i := range x.Apps {
			c := &x.Apps[i]
			c.Connected, c.State = on(string(c.App)), map[bool]string{true: "ready", false: "missing"}[on(string(c.App))]
		}
		x.WeChatReady = on("wechat")
		x.All, x.WeChatAll = x.All && on("lark"), x.WeChatAll && on("wechat")
		x.Chats = slices.DeleteFunc(slices.Clone(x.Chats), func(c desk.Chat) bool { return !on(string(c.App)) })
		x.Waiting = slices.DeleteFunc(slices.Clone(x.Waiting), func(w desk.Wait) bool { return !on(string(w.App)) })
		x.Trusts = slices.DeleteFunc(slices.Clone(x.Trusts), func(c desk.Trusted) bool { return !on(string(c.App)) })
		if len(names) == 0 {
			x.Asks, x.Board, x.Blocked, x.Awaits, x.Runs, x.Decide, x.Loosened = nil, nil, nil, nil, nil, nil, nil
			x.Learning, x.Delegates = desk.Learning{}, []desk.Delegate{}
		}
		if x.Receive != nil {
			r := *x.Receive
			r.Apps = slices.DeleteFunc(slices.Clone(r.Apps), func(r desk.Receiver) bool { return !on(string(r.App)) })
			r.X = &desk.Posts{}
			x.Receive = &r
		}
		mail := desk.Mailbox{Round: &desk.Round{Joins: true}}
		if on("mail") {
			mail = *x.Mail
		}
		x.Mail = &mail
		if !on("notes") {
			x.Notes = &desk.Notes{State: "none"}
		}
		if !on("douyin") {
			x.Douyin.Accounts, x.Douyin.Adding = nil, nil
		}
		x.WeCom, x.Front = &desk.Relay{Installed: true, On: on("wecom")}, &desk.Front{Connected: on("front")}
		if x.Net != nil {
			n := *x.Net
			n.Readings = slices.DeleteFunc(slices.Clone(n.Readings), func(r desk.Reading) bool { return !on(string(r.App)) })
			n.People = slices.DeleteFunc(slices.Clone(n.People), func(k desk.Known) bool {
				return !slices.ContainsFunc(k.Sides, func(s desk.Side) bool { return on(s.App) })
			})
			x.Net = &n
		}
	})
}

func (b *bench) pages() (out []string) {
	for _, p := range b.m.Places() {
		out = append(out, p.ID)
	}
	return out
}

// Every page and every part says what it goes by, and so does every section of
// the overview and of the settings. Who adds one decides that here.
func TestEveryPartSaysWhatItGoesBy(t *testing.T) {
	files, set := map[string]*ast.File{}, token.NewFileSet()
	for _, name := range []string{"model.go", "fit.go", "home.go", "shelves.go"} {
		x, err := parser.ParseFile(set, name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		files[name] = x
	}
	n := 0
	for _, name := range []string{"model.go", "fit.go"} {
		ast.Inspect(files[name], func(x ast.Node) bool {
			v, ok := x.(*ast.ValueSpec)
			if !ok || len(v.Names) != 1 || len(v.Values) != 1 {
				return true
			}
			text, ok := v.Values[0].(*ast.BasicLit)
			if id := v.Names[0].Name; ok && (strings.HasPrefix(id, "page") || strings.HasPrefix(id, "part")) {
				n++
				if _, said := goesBy[strings.Trim(text.Value, "\"")]; !said {
					t.Errorf("%s does not say in goesBy what has to be connected for it", id)
				}
			}
			return true
		})
	}
	if n != len(goesBy) {
		t.Errorf("found %d pages and parts, and %d in goesBy", n, len(goesBy))
	}
	b := open(t, demo.Normal, pageHome)
	for _, p := range b.m.places() {
		if _, said := goesBy[p.ID]; !said {
			t.Errorf("the page %q does not say what has to be connected for it", p.ID)
		}
	}
	// These say themselves whether there is something to show, whatever is connected.
	always := map[string][]string{
		"home": {"column", "sheet", "hero", "twiceNote", "behind", "late", "connectFirst", "forYou", "loosened", "handing", "whenFree", "board", "stuck", "onlyThere"},
		// What is on the pages of the settings has to be in knobs, too: see TestEverySettingHasAPlace.
		"generalPage": {"item", "Choose", "updateSection", "aloudSection", "doors"},
		"linksPage":   {"connections", "doors"},
		"aiPage":      {"aiSetting", "doors"},
		"learnPage":   {"item"},
		"trustPage":   {"item", "toggle", "doors"},
		"devicesPage": {"sealSection", "macSection", "farSection", "deviceSection", "backupSection"},
		"aboutPage":   {"aboutSection", "doors", "putAway"},
	}
	for fn := range always {
		file := "shelves.go"
		if fn == "home" {
			file = "home.go"
		}
		for _, d := range files[file].Decls {
			f, ok := d.(*ast.FuncDecl)
			if !ok || f.Name.Name != fn {
				continue
			}
			ast.Inspect(f, func(x ast.Node) bool {
				line, ok := x.(*ast.ExprStmt)
				if !ok {
					return true
				}
				call, ok := line.X.(*ast.CallExpr)
				if !ok {
					return true
				}
				if to, ok := call.Fun.(*ast.SelectorExpr); ok {
					if m, ok := to.X.(*ast.Ident); ok && m.Name == "m" && to.Sel.Name != "where" && to.Sel.Name != "Do" && !slices.Contains(always[fn], to.Sel.Name) {
						t.Errorf("%s: %s is shown without m.where, which says what it goes by", fn, to.Sel.Name)
					}
				}
				return true
			})
		}
	}
}

var situations = []struct {
	name  string
	on    []string
	pages []string
}{
	{"nothing", nil, []string{pageHome, pageChats, pageSessions, pageDaily, pageMemory, pageTools, pageSettings}},
	{"wechat", []string{"wechat"}, []string{pageHome, pageAssist, pageChats, pageSessions, pagePeople, pageDaily, pageDates, pageMemory, pageTools, pageSettings}},
	{"lark", []string{"lark"}, []string{pageHome, pageAssist, pageChats, pageSessions, pagePeople, pageDaily, pageDates, pageMemory, pageTools, pageSettings}},
	{"mail", []string{"mail"}, []string{pageHome, pageAssist, pageChats, pageSessions, pageDaily, pageTodos, pageDates, pageMemory, pageTools, pageMail, pageSettings}},
	{"all", []string{"lark", "wechat", "dingtalk", "slack", "telegram", "whatsapp", "mail", "calendar", "notes", "douyin", "wecom", "front"},
		[]string{pageHome, pageAssist, pageChats, pageSessions, pagePeople, pageDaily, pageTodos, pageDates, pageMemory, pageTools, pageMail, pageDouyin, pageWeCom, pageFront, pageSettings}},
}

func TestShowsWhatIsConnected(t *testing.T) {
	for _, x := range situations {
		b := open(t, demo.Normal, pageHome)
		b.only(x.on...)
		if got := b.pages(); !slices.Equal(got, x.pages) {
			t.Errorf("%s: %q", x.name, got)
		}
		w := b.m.T
		if got, want := b.tt.HasText(w.Fit.First), len(x.on) == 0; got != want {
			t.Errorf("%s: asks to connect one: %v", x.name, got)
		}
		b.tt = ui.NewTester(b.m.Main, 1080, 5200)
		b.turn(setLinks)
		// All that can be connected is listed, with what it adds.
		b.has(w.Shelves.Names[setLinks], w.Fit.Lead, w.Dates.MacTitle, w.Mail, w.Notes.Title, w.WeCom.Name, w.Douyin.Name)
		chat := slices.ContainsFunc(x.on, func(a string) bool { return slices.Contains(desk.Apps, desk.App(a)) })
		for text, want := range map[string]bool{w.TrustAll: slices.Contains(x.on, "lark"), w.TrustedList: chat, w.DelegateSection: chat, w.Net.MarkTitle: chat, w.KeepLearning: chat, w.Voice.Setting: chat || slices.Contains(x.on, "mail")} {
			got := false
			for _, page := range []string{setAI, setTrust, setLearn} {
				b.turn(page)
				got = got || b.tt.HasExactText(text)
			}
			if got != want {
				t.Errorf("%s: %q shows: %v", x.name, text, got)
			}
		}
	}
}

// What cannot be read now is still connected, and what nobody can say is as it
// was the last time.
func TestStaysWhileInTrouble(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.only("wechat", "mail")
	was := b.pages()
	state := func(what string, fn func(x *desk.Snapshot)) {
		t.Helper()
		before := b.m.snap.Peek()
		b.alter(fn)
		if got := b.pages(); !slices.Equal(got, was) {
			t.Errorf("%s: %q", what, got)
		}
		b.m.snap.Set(before)
		b.settle()
	}
	of := func(connected bool, state string) func(x *desk.Snapshot) {
		return func(x *desk.Snapshot) {
			x.Apps = []desk.Connection{{App: desk.WeChat, Connected: connected, State: state}}
		}
	}
	state("signed out", of(true, "signin"))
	state("in trouble", of(true, "trouble"))
	state("skipped", of(false, "skipped"))
	state("mail-use says nothing yet", func(x *desk.Snapshot) { x.Mail = &desk.Mailbox{Round: &desk.Round{}} })
	b.alter(func(x *desk.Snapshot) { x.Notes = &desk.Notes{State: "failed", Said: "disk I/O error"} })
	if !b.m.fits(partNotes) {
		t.Error("the notes are gone because memory-use gave no answer")
	}
	for _, p := range []phase{loading, failed} {
		b.m.phase.Set(p)
		b.alter(func(x *desk.Snapshot) { *x = desk.Snapshot{Douyin: x.Douyin} })
		if !b.m.linked("wechat") || !b.m.linked(byMail) || b.m.linked(byLark) || b.m.linked(byDouyin) {
			t.Error("not as it was before shikigami went away")
		}
	}
	b.m.phase.Set(ready)

	// The next start begins with what was kept.
	kept := b.m.Bonds
	b = open(t, demo.Normal, pageHome)
	b.only()
	b.m.Bonds = kept
	b.alter(func(x *desk.Snapshot) { x.Mail = &desk.Mailbox{Round: &desk.Round{}} })
	if !slices.Contains(b.pages(), pageMail) {
		t.Error("the mails are gone until mail-use answers")
	}
}

// Disconnected, a page goes away, but not under the user. Connected again it is
// back with what it had.
func TestGoesAndComesBack(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.only("lark", "mail")
	was := b.m.snap.Peek()
	b.m.Go(pageMail)
	b.settle()
	b.only("lark")
	if !slices.Contains(b.pages(), pageMail) || b.m.Page() != pageMail {
		t.Error("the page went away under the user")
	}
	b.m.Go(pageHome)
	b.settle()
	if slices.Contains(b.pages(), pageMail) || slices.Contains(b.pages(), pageTodos) {
		t.Errorf("%q", b.pages())
	}
	b.m.snap.Set(was)
	b.settle()
	if !slices.Contains(b.pages(), pageMail) || !slices.Contains(b.pages(), pageTodos) {
		t.Errorf("%q", b.pages())
	}
}

// What is connected and not wanted is put away where it was connected. The
// search still finds it.
func TestPutAside(t *testing.T) {
	b := within(t, demo.Normal, setLinks)
	b.tt = ui.NewTester(b.m.Main, 1080, 5200)
	b.settle()
	w := b.m.T
	b.click(w.Fit.Away + " " + w.Mail)
	if slices.Contains(b.pages(), pageMail) || !slices.Contains(b.pages(), pageTodos) {
		t.Errorf("%q", b.pages())
	}
	if i := slices.IndexFunc(b.m.places(), func(p Place) bool { return p.ID == pageMail }); !b.m.places()[i].there() {
		t.Error("not found by search")
	}
	b.click(w.Fit.Back + " " + w.Mail)
	if !slices.Contains(b.pages(), pageMail) {
		t.Error("not back")
	}
	b.alter(func(x *desk.Snapshot) { x.Aside = nil })
	if b.tt.HasText(w.Fit.Away) {
		t.Error("a button that an older shikigami does not know")
	}
}

// SHOTS=dir draws the five situations, to look at.
func TestFitShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range situations {
		for _, tag := range []string{"zh-Hans", "en"} {
			for look, name := range []string{"", "light", "dark"} {
				if look == 0 {
					continue
				}
				for page, high := range map[string]float32{pageHome: 1000, setLinks: 2600, pageChats: 760} {
					b := within(t, demo.Normal, page)
					b.speak(tag)
					b.m.Appearance.Set(look)
					b.only(x.on...)
					b.tt = ui.NewTester(b.m.Main, 1080, high)
					b.tt.SetDark(look == 2)
					b.settle()
					b.tt.Advance(time.Second)
					shoot(t, filepath.Join(dir, "fit-"+x.name+"-"+page+"-"+tag+"-"+name+".png"), b.tt.Image())
				}
			}
		}
	}
}

func TestLocalMeetingWithoutMailOrNotes(t *testing.T) {
	b := open(t, demo.Normal, pageMemory)
	b.only()
	b.m.root().MemoryList.Set(1)
	b.alter(func(x *desk.Snapshot) {
		x.Mail = nil
		x.Todos = &desk.Todos{Level: "off", Items: []desk.Todo{{Title: "Local task", Recording: "minutes:abc"}}}
		x.Notes = &desk.Notes{State: "none", Recordings: &desk.Recordings{Shown: true, List: []desk.Recording{{ID: "minutes:abc", Title: "Local summary", State: "read", Open: true}}}}
	})
	if !b.m.placed(pageTodos) {
		t.Fatal("local tasks hidden without mail")
	}
	b.has("Local summary")
}
