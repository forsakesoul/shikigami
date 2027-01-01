package view

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) tool(id string) desk.Tool { return b.m.toolOf(id) }

func TestToolInstallAsks(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	x := b.tool("android-use")
	b.click(b.m.T.Tools.Install + " " + x.Title)
	if !b.tt.HasText(b.m.T.Ask[desk.ToolAdd].Title(x.Title)) || b.tool("android-use").State != desk.ToolNone {
		t.Fatalf("not asked first: %q", b.tt.Texts())
	}
	b.click(b.m.T.Cancel)
	if b.tool("android-use").State != desk.ToolNone || b.m.toolOn.Peek() != "" {
		t.Fatal("installed after a no, or went to its page")
	}
	b.click(b.m.T.Tools.Install + " " + x.Title)
	b.click(b.m.T.Ask[desk.ToolAdd].Yes)
	if b.tool("android-use").State != desk.ToolReady {
		t.Fatal(b.tool("android-use").State)
	}
}

// What gets to see passwords or chats is looked at before it can be installed.
func TestSensitiveToolIsShownFirst(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	x := b.tool("bitwarden-use")
	if b.tt.HasText(b.m.T.Tools.Install + " " + x.Title) {
		t.Error("installs from the list")
	}
	b.click(b.m.T.Tools.LookFirst + " " + x.Title)
	if b.m.toolOn.Peek() != x.ID || !b.tt.HasText(x.Sees[0]) {
		t.Fatalf("%q", b.tt.Texts())
	}
	b.goBack()
	if b.m.toolOn.Peek() != "" {
		t.Error("did not go back")
	}
}

// A vault that gives passwords to anybody is said on its page, and one press changes it.
func TestOpenVaultIsSaid(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	w, x := b.m.T.Tools, b.tool("bitwarden-use")
	b.m.showTool(x.ID)
	b.tt.Frame()
	if b.tt.HasText(w.Open) {
		t.Fatal("said without a reason")
	}
	b.click(w.Install)
	b.click(b.m.T.Ask[desk.ToolAdd].Yes)
	b.alter(func(s *desk.Snapshot) {
		box := *s.Tools
		box.Items = append([]desk.Tool(nil), box.Items...)
		for i := range box.Items {
			if box.Items[i].ID == x.ID {
				box.Items[i].Open = true
			}
		}
		s.Tools = &box
	})
	if !b.tt.HasText(w.Open) {
		t.Fatalf("not said: %q", b.tt.Texts())
	}
	b.click(w.Guard)
	b.click(b.m.T.Ask[desk.ToolGuard].Yes)
	if b.tt.HasText(w.Open) || b.tool(x.ID).Open {
		t.Fatal("still open")
	}
}

// With a reason from use the page tells that, and does not blame the network.
func TestToolTroubleSaysWhy(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	w, x := b.m.T.Tools, b.tool("chrome-use")
	b.alter(func(s *desk.Snapshot) {
		box := *s.Tools
		box.Trouble = &desk.ToolTrouble{What: "upgrade", ID: x.ID}
		s.Tools = &box
	})
	b.has(dotted(x.Title, w.Troubles["upgrade"]))
	b.alter(func(s *desk.Snapshot) {
		box := *s.Tools
		box.Trouble = &desk.ToolTrouble{What: "upgrade", ID: x.ID, Said: "GitHub API rate limit reached"}
		s.Tools = &box
	})
	b.has(dotted(x.Title, w.Troubles["upgrade-said"]) + "\nGitHub API rate limit reached")
}

func TestToolComparesTriesAndGoes(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	w := b.m.T.Tools
	b.m.showTool("chrome-use")
	b.settle()
	x := b.tool("chrome-use")
	for _, want := range []string{w.Uncompared, x.Page.Compare.Instead, x.Page.Compare.Evidence} {
		if !b.tt.HasText(want) {
			t.Errorf("no %q", want)
		}
	}
	if b.tt.HasText(w.TriesSub) {
		t.Error("to be tried before it is installed")
	}
	b.click(w.Install)
	b.click(b.m.T.Ask[desk.ToolAdd].Yes)
	b.click(w.Try + " " + x.Page.Tries[0].Say)
	b.click(b.m.T.Ask[desk.ToolTry].Yes)
	if !b.tt.HasText(w.TryDone) {
		t.Fatalf("%q", b.tt.Texts())
	}
	b.click(w.PutAway)
	b.click(w.Remove)
	b.click(b.m.T.Ask[desk.ToolRemove].Yes)
	if b.tool("chrome-use").State != desk.ToolNone {
		t.Error(b.tool("chrome-use").State)
	}
}

func TestToolColorsThatAreNone(t *testing.T) {
	for _, c := range []string{"", "red", "#12", "#gggggg", "#1234567"} {
		if isHex(c) {
			t.Error(c)
		}
	}
	toolInk(desk.Tool{Colors: []string{"x", "y"}})
}

// TOOL_SHOTS=dir draws the pages, to look at.
// A tool too old for something is said wherever that is, with an update to
// press only where pressing helps.
func TestToolTooOldIsSaid(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	w := b.m.T.Tools
	old := func(why string) {
		b.alter(func(s *desk.Snapshot) {
			box := *s.Tools
			box.Short = []desk.ShortTool{{ID: "mail-use", Have: "1.3.2", Least: "1.4.0", Why: why, Text: "mail-use 1.3.2 is too old", For: []string{"mailbox"}}}
			s.Tools = &box
		})
	}
	for _, why := range []string{"soon", "unreleased", "busy", "off", "failed"} {
		old(why)
		b.has("mail-use 1.3.2 is too old")
		if got, want := b.tt.HasText(w.Now), why == "off" || why == "failed"; got != want {
			t.Errorf("%s: a button is %v", why, got)
		}
	}
	b.m.showTool("mail-use")
	b.settle()
	old("off") // opening a page has the tools looked at anew
	b.has("mail-use 1.3.2 is too old")
	b.m.showTool("chrome-use")
	b.settle()
	old("off")
	if b.tt.HasText("mail-use 1.3.2 is too old") {
		t.Error("said on the page of another tool")
	}
	b.m.showTool("")
	b.settle()
	old("off")
	b.click(w.Now + " mail-use")
	if x := b.tool("mail-use"); x.Behind {
		t.Error("not updated")
	}
}

// What the AI reads about a tool was left alone by an update: it is said, and
// replaced on a press.
func TestToolOldCopyIsReplaced(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	b.alter(func(s *desk.Snapshot) {
		box := *s.Tools
		box.Copies = []desk.ToolCopies{{ID: "ocs", Text: "the old text about ocs"}}
		s.Tools = &box
	})
	b.has("the old text about ocs")
	b.click(b.m.T.Tools.NewCopy + " ocs")
	if b.tt.HasText("the old text about ocs") {
		t.Error("still there")
	}
}

func TestToolShots(t *testing.T) {
	dir := os.Getenv("TOOL_SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range words.Tags {
		for _, x := range []struct {
			name, id string
			h        float32
		}{{"list", "", 1180}, {"chrome", "chrome-use", 1180}, {"mail", "mail-use", 620}} {
			for _, dark := range []bool{false, true} {
				b := open(t, demo.Normal, pageTools)
				b.d.Speak(lang)
				b.m.Speak(words.For(lang))
				b.settle()
				if x.id == "chrome-use" && dark {
					b.m.Do(desk.Action{Do: desk.ToolUpgrade, ID: x.id})
					b.settle()
					b.m.Do(desk.Action{Do: desk.ToolTry, ID: x.id, Text: "0"})
					b.settle()
					b.m.confirm(b.m.question.Peek())
					b.settle()
				}
				b.m.showTool(x.id)
				b.tt.Close()
				b.tt = ui.NewTester(b.m.Main, 1020, x.h)
				b.tt.SetDark(dark)
				b.tt.SetScale(2)
				b.settle()
				if x.id == "" {
					b.alter(func(s *desk.Snapshot) {
						box := *s.Tools
						box.Short = []desk.ShortTool{{ID: "mail-use", Why: "off", Text: "mail-use 1.3.2 太旧，查新邮件要 1.4.0。自动更新关着"}, {ID: "chrome-use", Why: "unreleased", Text: "chrome-use 1.3.9 太旧，替会话登录网站要 1.4.0。这一版还没发布，发布后会自动装上"}}
						box.Copies = []desk.ToolCopies{{ID: "ocs", Text: "ocs 给 AI 看的使用说明还是旧的：你这份和官方发布的不一样，可能有人改过，所以更新时没动它。换成新的会把旧的留一份备份。"}}
						s.Tools = &box
					})
				}
				b.tt.Advance(2 * time.Second)
				look := map[bool]string{false: "light", true: "dark"}[dark]
				shoot(t, filepath.Join(dir, x.name+"-"+lang+"-"+look+".png"), b.tt.Image())
			}
		}
	}
}

// The setup and install controls must have space even with translated labels.
func TestToolGridResize(t *testing.T) {
	b := open(t, demo.Normal, pageTools)
	b.speak("es")
	for _, group := range b.m.box().Groups {
		if group.ID == "phone" {
			b.has(group.Title)
		}
	}
	for _, width := range []float32{1040, 760, 1040} {
		b.tt.Resize(width, 1050)
		b.settle()
		first, ok := b.tt.Find(b.tool("iphone-use").Title)
		second, found := b.tt.Find(b.tool("android-use").Title)
		if !ok || !found {
			t.Fatalf("missing phone tools at width %v", width)
		}
		if stacked := second.Y >= first.Y+first.H; stacked != (width == 760) {
			t.Errorf("width %v: iPhone %v, Android %v", width, first, second)
		}
	}
}
