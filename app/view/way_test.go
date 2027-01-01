package view

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// backs are the buttons that lead back, by what they are called.
func (b *bench) backs() (out []string) {
	for _, a := range b.tt.AccessAll() {
		if strings.HasPrefix(a.Name, b.m.T.Made.Back+" ") && a.Role == ui.RoleButton && a.Bounds.W > 0 {
			out = append(out, a.Name)
		}
	}
	return out
}

// escape presses it with the pointer off everything: what is shown for the thing
// under it takes the key first.
func (b *bench) escape() {
	b.tt.MoveTo(ui.Point{X: 1, Y: 1})
	b.settle()
	b.tt.Key(0, ui.KeyEscape)
	b.settle()
}

// goBack presses the one button that leads back.
func (b *bench) goBack() {
	b.Helper()
	all := b.backs()
	if len(all) != 1 {
		b.Fatalf("%d ways back: %q", len(all), all)
	}
	b.click(all[0])
	b.settleFor(80 * time.Millisecond)
}

// jumps are the ways out of what a page shows.
var jumps = map[string]func(m *Model){
	"a page":            func(m *Model) { m.Go(pageDates) },
	"a person":          func(m *Model) { m.showPerson("p1") },
	"a matter":          func(m *Model) { m.openThing("t1") },
	"somebody's map":    func(m *Model) { m.mapOf("p1", "林知夏") },
	"all with somebody": func(m *Model) { m.With("p1", "林知夏") },
	"a word":            func(m *Model) { m.openHit(desk.Hit{Kind: "word", Ref: "流水单号", Title: "流水单号"}) },
	"a day":             func(m *Model) { m.openHit(desk.Hit{Kind: "date"}) },
	"a tool":            func(m *Model) { m.showTool("chrome-use") },
	"a setting":         func(m *Model) { m.toSetting(setLinks) },
	"the rules":         func(m *Model) { m.showRules("") },
	"their days":        func(m *Model) { m.dayOf(subject{"person", "p1", "林知夏"}, "") },
	"who waits":         func(m *Model) { m.toWaits() },
	"all chats":         func(m *Model) { m.toAll() },
	"what is learned":   func(m *Model) { m.toLearning() },
}

// From every page every jump leads back to it, with one button, and then there
// is none.
func TestEveryJumpReturns(t *testing.T) {
	for _, page := range []string{pageHome, pageAssist, pageDaily, pageChats, pageMail, pageDouyin, pageFront, pagePeople, pageTodos, pageDates, pageMemory, pageTools, pageSettings} {
		t.Run(page, func(t *testing.T) {
			b := open(t, demo.Normal, page)
			for name, jump := range jumps {
				b.m.Visit(page)
				b.settle()
				if l := b.backs(); len(l) > 0 {
					t.Fatalf("%s: begun anew it has %q", name, l)
				}
				was := b.m.whereNow()
				b.m.post(func() { jump(b.m) })
				b.settleFor(80 * time.Millisecond)
				if b.m.whereNow().same(was) {
					continue // there already
				}
				if name == "a matter" && b.m.memo.Peek().One.Title == "" {
					t.Fatal("the matter is not there")
				}
				if len(b.m.trail.Peek()) != 1 {
					t.Fatalf("%s: %d steps", name, len(b.m.trail.Peek()))
				}
				b.goBack()
				if now := b.m.whereNow(); !now.same(was) || now.list != was.list || ui.Untrack(b.m.returns) {
					t.Errorf("%s: back on %s %s %s, more %v", name, now.page, now.made, now.tool, ui.Untrack(b.m.returns))
				}
			}
		})
	}
}

// Nothing changes the page but through the way back, and nothing forgets the
// way but the menus.
func TestNoJumpPastTheWay(t *testing.T) {
	// What changes where one is, and who may do so outside of a jump.
	sets := map[string][]string{
		"page": {"leadTo", "restore"}, "toolOn": {"leadTo", "restore", "showTool"}, "madeOn": {"leadTo", "restore", "enter", "inside", "licence"},
		"folksOn": {"leadTo", "restore", "chats"}, "yearOn": {"leadTo", "restore", "back", "lookBack", "review", "show"}, "trail": {"jump", "Visit", "back"},
	}
	calls := map[string][]string{
		"leadTo": {"Go", "Visit"}, "enter": {"goUp", "madePage"},
		"Visit": {"sidebar", "palette", "Phone", "serve", "unpair", "begin", "handover"},
	}
	files := token.NewFileSet()
	all, err := parser.ParseDir(files, ".", func(f fs.FileInfo) bool { return !strings.HasSuffix(f.Name(), "_test.go") }, 0)
	if err != nil {
		t.Fatal(err)
	}
	seen := 0
	for _, pkg := range all {
		for _, file := range pkg.Files {
			for _, d := range file.Decls {
				fn, ok := d.(*ast.FuncDecl)
				if !ok || fn.Body == nil {
					continue
				}
				var walk func(n ast.Node, jumping bool)
				walk = func(n ast.Node, jumping bool) {
					ast.Inspect(n, func(x ast.Node) bool {
						call, ok := x.(*ast.CallExpr)
						if !ok {
							return true
						}
						to, ok := call.Fun.(*ast.SelectorExpr)
						if !ok {
							return true
						}
						if name := to.Sel.Name; name == "jump" || name == "toMemory" {
							for _, a := range call.Args {
								walk(a, true)
							}
							return false
						}
						may, what := calls[to.Sel.Name], to.Sel.Name
						if of, ok := to.X.(*ast.SelectorExpr); ok && to.Sel.Name == "Set" {
							may, what = sets[of.Sel.Name], of.Sel.Name
						}
						if may == nil {
							return true
						}
						seen++
						if !jumping && !slices.Contains(may, fn.Name.Name) {
							t.Errorf("%s: %s changes %s without a way back: put it into m.jump", files.Position(call.Pos()), fn.Name.Name, what)
						}
						return true
					})
				}
				walk(fn.Body, false)
			}
		}
	}
	if seen < 30 {
		t.Errorf("only %d places looked at", seen)
	}
}

// What was chosen, looked for and scrolled to is there again.
func TestBackAsItWas(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.tt.Resize(1080, 500)
	b.settle()
	scroll := func() float32 { y, _ := b.m.whereNow().kept["scroll page"].(float32); return y }
	b.tt.Scroll(ui.Point{X: 600, Y: 300}, 0, 260)
	b.settle()
	was := scroll()
	if was < 100 {
		t.Fatalf("scrolled to %v", was)
	}
	b.m.showPerson("p1")
	b.settle()
	b.goBack()
	if got := scroll(); got != was {
		t.Errorf("scrolled to %v, not %v", got, was)
	}

	// The card that is open, and the words looked for.
	b.tt.Resize(1300, 2800)
	b.card("p1")
	kept := b.m.whereNow().kept
	if kept["chosen"] != "p1" {
		t.Fatalf("open: %v", kept)
	}
	b.m.openThing("t1")
	b.settle()
	if l := b.backs(); len(l) != 1 || !strings.Contains(l[0], "林知夏") {
		t.Fatalf("leads back to %q", l)
	}
	b.goBack()
	if got := b.m.whereNow().kept["chosen"]; got != "p1" {
		t.Errorf("open: %v", got)
	}

	// Chats: the tab, the spot and the search.
	b.m.Visit(pageChats)
	b.m.talkScope.Set(2)
	b.settle()
	if err := b.tt.Focus(b.m.T.SearchChats); err != nil {
		t.Fatal(err)
	}
	b.tt.Type("x")
	b.settle()
	b.m.toSetting(setLinks)
	b.settle()
	b.goBack()
	if now := b.m.whereNow(); now.scope != 2 || now.kept["find"] != "x" {
		t.Errorf("not as it was: %d %v", now.scope, now.kept)
	}
}

// Several jumps are as many steps back, by button, key and mouse; the sidebar
// begins anew.
func TestStepByStep(t *testing.T) {
	b := open(t, demo.Normal, pageDaily)
	b.m.openThing("t1")
	b.settle()
	b.m.showPerson("p1")
	b.settle()
	b.m.showTool("chrome-use")
	b.settle()
	b.goBack()
	if b.m.Page() != pagePeople {
		t.Fatalf("on %s", b.m.Page())
	}
	b.tt.Key(ui.Cmd, ui.KeyBracketLeft)
	b.settle()
	if b.m.Page() != pageMemory || b.m.memo.Peek().Open != "t1" {
		t.Fatalf("on %s", b.m.Page())
	}
	b.tt.Key(0, ui.KeyBack)
	b.settle()
	if b.m.Page() != pageDaily || len(b.backs()) > 0 {
		t.Fatalf("on %s, back to %q", b.m.Page(), b.backs())
	}
	b.m.showPerson("p1")
	b.settle()
	b.escape()
	if b.m.Page() != pageDaily {
		t.Errorf("Escape stays on %s", b.m.Page())
	}
	b.m.toSetting(setLinks)
	b.settle()
	b.click(b.m.T.Settings) // its row in the sidebar
	if b.m.madeOn.Peek() != "" || ui.Untrack(b.m.returns) {
		t.Errorf("not anew: %q, back to %q", b.m.madeOn.Peek(), b.backs())
	}
}

// Escape belongs to a field that is being written in, and to a dialog.
func TestEscapeIsNotTaken(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.m.Go(pageChats)
	b.settle()
	if err := b.tt.Focus(b.m.T.SearchChats); err != nil {
		t.Fatal(err)
	}
	b.tt.Type("x")
	for range 2 { // the first clears it
		b.escape()
		if b.m.Page() != pageChats {
			t.Fatal("left the page while writing")
		}
	}
	b.m.Visit(pageHome)
	b.m.Go(pageTodos)
	b.m.supporting.Set(true)
	b.settle()
	b.escape() // what its button is called, which is shown while that has the keyboard
	b.escape()
	if b.m.Page() != pageTodos || b.m.supporting.Peek() {
		t.Errorf("on %s, the dialog is open: %v", b.m.Page(), b.m.supporting.Peek())
	}
}

// What is gone by then leaves its page, without an error.
func TestBackToWhatIsGone(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	said := 0
	b.m.openThing("t1")
	b.settle()
	b.m.showPerson("p1")
	b.settle()
	q, err := b.d.Do(t.Context(), desk.Action{Do: desk.ForgetThing, ID: "t1"})
	if err != nil || q == nil {
		t.Fatal(q, err)
	}
	if err := b.d.Confirm(t.Context(), q.ID); err != nil {
		t.Fatal(err)
	}
	b.settle()
	b.m.say = func(ui.Toast) { said++ }
	b.goBack()
	if x := b.m.memo.Peek(); b.m.Page() != pageMemory || x.Open != "" || said > 0 {
		t.Errorf("on %s at %q, %d messages", b.m.Page(), x.Open, said)
	}
	b.goBack()
	if b.m.Page() != pageHome {
		t.Errorf("on %s", b.m.Page())
	}
	b.m.showTool("chrome-use")
	b.settle()
	b.m.toSetting(setLinks)
	b.settle()
	b.alter(func(x *desk.Snapshot) {
		box := *x.Tools
		box.Items = slices.DeleteFunc(slices.Clone(box.Items), func(t desk.Tool) bool { return t.ID == "chrome-use" })
		x.Tools = &box
	})
	b.goBack()
	if b.m.Page() != pageTools || b.m.toolOn.Peek() != "" {
		t.Errorf("on %s %s", b.m.Page(), b.m.toolOn.Peek())
	}
}

// The steps on the map come first, then the place that led to it, all with one
// button.
func TestMapThenBack(t *testing.T) {
	b := openMap(t, demo.Normal, "zh-Hans", 1240, 800)
	b.m.Visit(pageDaily)
	b.settle()
	b.m.mapOf("p1", "林知夏")
	b.settleFor(80 * time.Millisecond)
	x := b.m.memo.Peek().Map.Near[0]
	b.m.stepTo(stop{x.Kind, x.Ref, x.Name})
	b.settleFor(80 * time.Millisecond)
	if l := b.backs(); len(l) != 1 || !strings.Contains(l[0], "林知夏") {
		t.Fatalf("leads back to %q", l)
	}
	b.goBack()
	if b.m.Page() != pageMemory || b.middle() != "林知夏" {
		t.Fatalf("on %s, around %s", b.m.Page(), b.middle())
	}
	b.goBack()
	if b.m.Page() != pageDaily || len(b.backs()) > 0 {
		t.Fatalf("on %s", b.m.Page())
	}
}

// In the window of another Mac it is the same, and apart from this one.
func TestBackThere(t *testing.T) {
	b, m, _ := whole(t, "zh-Hans", demo.Normal)
	m.Visit(pageHome)
	b.settle()
	m.showPerson("p1")
	b.settle()
	m.openThing("t1")
	b.settle()
	if ui.Untrack(b.m.returns) {
		t.Error("this Mac has the way of the other")
	}
	b.goBack()
	if m.Page() != pagePeople {
		t.Fatalf("on %s", m.Page())
	}
	b.tt.Key(ui.Cmd, ui.KeyBracketLeft)
	b.settle()
	if m.Page() != pageHome || len(b.backs()) > 0 {
		t.Errorf("on %s", m.Page())
	}
}

// A phone goes back by its own gesture, which is its key for it, and by the
// button. At the beginning the key is left to the system.
func TestBackOnAPhone(t *testing.T) {
	for _, tag := range words.Tags {
		b := phone(t, demo.Normal, pageHome, tag, Remote{})
		if ui.Untrack(b.m.returns) {
			t.Fatal("there is a way back at the beginning")
		}
		for name, jump := range map[string]func(){
			"settings": func() { b.m.toSetting(setLinks) }, "who waits": b.m.toWaits, "their days": func() { b.m.dayOf(subject{"person", "p1", "x"}, "") },
			"people": func() { b.m.jump(func() { b.m.leadTo(pageChats); b.m.folksOn.Set(true) }) }, "rules": func() { b.m.showRules("") },
		} {
			was := b.m.whereNow()
			b.m.post(jump)
			b.settle()
			if b.m.whereNow().same(was) {
				t.Fatalf("%s: %s leads nowhere", tag, name)
			}
			b.goBack()
			if !b.m.whereNow().same(was) {
				t.Errorf("%s: %s: back on %s", tag, name, b.m.Page())
			}
			b.m.post(jump)
			b.settle()
			b.tt.Key(0, ui.KeyBack)
			b.settle()
			if !b.m.whereNow().same(was) || ui.Untrack(b.m.returns) {
				t.Errorf("%s: %s: the gesture leads to %s", tag, name, b.m.Page())
			}
		}
		if dir := os.Getenv("SHOTS"); dir != "" {
			b.m.toSetting(setLinks)
			b.settle()
			shoot(t, dir+"/way-phone-"+tag+".png", b.tt.Image())
		}
	}
}

func TestBackPictures(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	for _, tag := range words.Tags {
		b := open(t, demo.Normal, pageDaily)
		b.speak(tag)
		b.tt.Resize(1180, 760)
		for name, jump := range map[string]func(){
			"person": func() { b.m.showPerson("p1") }, "matter": func() { b.m.showPerson("p1"); b.m.openThing("t1") }, "setting": func() { b.m.toSetting(setLinks) },
			"tool": func() { b.m.Visit(pageTodos); b.m.showTool("chrome-use") }, "dates": func() { b.m.openThing("t1"); b.m.Go(pageDates) }, "chats": b.m.toAll, "map": func() { b.m.MemoryList.Set(0); b.m.mapOf("p1", "林知夏") },
		} {
			b.m.Visit(pageDaily)
			b.m.MemoryList.Set(1)
			b.settle()
			jump()
			b.settleFor(300 * time.Millisecond)
			shoot(t, dir+"/way-"+name+"-"+tag+".png", b.tt.Image())
		}
	}
}

// TestEveryButtonReturns presses everything on every page, and wherever that
// leads there is one way back. It takes minutes, so only when asked for.
func TestEveryButtonReturns(t *testing.T) {
	if os.Getenv("SHIKIGAMI_WAY") == "" {
		t.Skip("SHIKIGAMI_WAY is not set")
	}
	was := openLink
	openLink = func(string) {}
	defer func() { openLink = was }()
	for _, page := range []string{pageHome, pageAssist, pageDaily, pageChats, pageMail, pageDouyin, pageFront, pagePeople, pageTodos, pageDates, pageMemory, pageHandover, pageTools, pageSettings, setGeneral, setLinks, setAI, setTrust, setDevices, setAbout} {
		done, led := map[string]bool{}, 0
		b := within(t, demo.Normal, page)
		for {
			var next ui.AccessInfo
			for _, a := range b.tt.AccessAll() {
				if a.Name != "" && a.Bounds.X > sidebarWidth && a.Bounds.W > 0 && a.Role == ui.RoleButton && !done[a.Name] && !a.Disabled && a.Name != b.m.T.Made.Back && !strings.HasSuffix(a.Name, "年终总结") && !strings.Contains(strings.ToLower(a.Name), "copy") && !strings.Contains(a.Name, "复制") && !strings.Contains(a.Name, "拷贝") {
					next = a
					break
				}
			}
			if next.Name == "" {
				break
			}
			done[next.Name] = true
			from := b.m.whereNow()
			pressed := make(chan bool)
			go func() { b.pressAt(next); close(pressed) }()
			select {
			case <-pressed:
			case <-time.After(15 * time.Second): // a file or the clipboard, which a test has none of
				t.Logf("%s: %s waits for the system", page, next.Name)
				b = within(t, demo.Normal, page)
				continue
			}
			if now := b.m.whereNow(); !now.same(from) {
				led++
				if l := b.backs(); len(l) != 1 {
					t.Errorf("%s: %s leads to %s %s%s with the ways back %q", page, next.Name, now.page, now.made, now.tool, l)
				} else if b.goBack(); !b.m.whereNow().same(from) {
					t.Errorf("%s: %s: back on %s", page, next.Name, b.m.Page())
				}
			}
			b = within(t, demo.Normal, page)
		}
		t.Logf("%s: %d buttons, %d lead away", page, len(done), led)
	}
}

// Nothing of a place is left out when it is kept.
func TestTraceIsWhole(t *testing.T) {
	if n := reflect.TypeFor[trace]().NumField(); n != 23 {
		t.Errorf("%d parts: see that whereNow and restore have the new one, then count it here", n)
	}
}
