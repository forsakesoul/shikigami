package view

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/pair"
	"github.com/leeguooooo/shikigami/app/words"
)

// everything has every setting there is.
func everything(t *testing.T) *bench {
	b := open(t, demo.Normal, pageSettings)
	b.tt.Close()
	b.m.AppVersion, b.m.Updater = "1.2.3", &fakeUpdater{}
	b.m.PlaceIsland = func(IslandPlace) error { return nil }
	b.m.LookPermits = func() {
		b.m.Permitted(map[string]string{Notices: "granted", Terminals: "granted", Calendar: "granted", Reminders: "granted"})
	}
	b.tt = ui.NewTester(b.m.Main, 1080, 5000)
	b.m.Problems.Set(desk.Problems{Mode: desk.ProblemsAsk})
	b.m.Stats.Set(desk.Stats{State: desk.StatsOn, Counted: true})
	b.d.Allow("c2", "对账脚本", "改测试环境", "net.md#VPN", "只报结论")
	b.alter(func(x *desk.Snapshot) {
		n := *x.Notify
		n.Decide = desk.OnIsland
		x.Notify, x.Folder = &n, "needed"
	})
	b.settle()
	return b
}

// Every setting belongs to a page, is drawn there and nowhere else, and nothing
// is drawn that the list does not know. Who adds one is stopped here.
func TestEverySettingHasAPlace(t *testing.T) {
	var drawn []string
	stood = func(id string) { drawn = append(drawn, id) }
	defer func() { stood = func(string) {} }()
	b := everything(t)
	seen := map[string]bool{}
	for _, x := range shelves() {
		if up := shelfOf(x.in); x.in != "" && (up.id == "" || up.in != "") {
			t.Errorf("%s is below %q, which is no group", x.id, x.in)
		}
		if !b.m.has(x.id) {
			t.Errorf("nothing on %s", x.id)
			continue
		}
		drawn = nil
		b.turn(x.id)
		var want []string
		for _, k := range b.m.knobs(b.m.T) {
			if k.on == x.id && k.id != k.on {
				want = append(want, k.id)
				if seen[k.id] {
					t.Errorf("%s is there twice", k.id)
				}
				seen[k.id] = true
			}
		}
		slices.Sort(want)
		slices.Sort(drawn)
		if got := slices.Compact(slices.Clone(drawn)); !slices.Equal(got, want) {
			t.Errorf("%s shows\n%q, and the search knows\n%q", x.id, got, want)
		}
	}
	for _, k := range b.m.knobs(b.m.T) {
		if shelfOf(k.on).id == "" {
			t.Errorf("%s is on %q, which is no page", k.id, k.on)
		}
	}
}

// Each is found in all four languages by its name, whichever language is on,
// and a press leads to it.
func TestEverySettingIsFound(t *testing.T) {
	b := everything(t)
	for _, tag := range words.Tags {
		for _, k := range b.m.knobs(words.For(tag)) {
			if k.title == "" {
				t.Errorf("%s: %s has no name", tag, k.id)
			}
			if !slices.ContainsFunc(b.m.sought(k.title), func(x knob) bool { return x.id == k.id && x.on == k.on }) {
				t.Errorf("%s: %q does not find %s", tag, k.title, k.id)
			}
		}
	}
	w := b.m.T
	b.m.Go(pageSettings)
	b.settle()
	b.click(w.Shelves.Find)
	b.tt.Type("quiet hours")
	b.settle()
	b.has(w.Notify.Quiet, w.Shelves.Names[setGeneral]+" > "+w.Notify.Title)
	if b.tt.HasExactText(w.Shelves.Names[setDevices]) {
		t.Error("the groups are still there")
	}
	b.click(w.Notify.Quiet)
	if b.m.madeOn.Peek() != madeShelf+":"+setNotices || b.m.aim.Peek() != "quiet" {
		t.Errorf("on %q, at %q", b.m.madeOn.Peek(), b.m.aim.Peek())
	}
	b.has(w.Notify.QuietSub)
	b.settleFor(shineFor + 100*time.Millisecond)
	if b.m.aim.Peek() != "" {
		t.Error("it still stands out")
	}
	b.click(w.Made.Back)
	b.has(w.Appearance)
	b.click(w.Made.Back)
	b.click(w.Shelves.Find)
	b.tt.Type("zzzz")
	b.settle()
	b.has(w.Shelves.None)
}

// Led to from far away it scrolls into view, also in a small window.
func TestLedToItself(t *testing.T) {
	b := everything(t)
	b.tt.Resize(860, 560)
	b.m.toSetting("copy")
	b.settle()
	r, there := b.tt.Find(b.m.T.Backup.File)
	if !there || r.Y < 0 || r.Y+r.H > 560 {
		t.Errorf("at %+v, %v", r, there)
	}
	b.m.toSetting("nothing of the kind")
	b.settle()
	if b.m.madeOn.Peek() != "" || b.m.Page() != pageSettings {
		t.Error("not the first page")
	}
}

// What is not connected has no settings, but its name finds the line where it
// is connected.
func TestUnconnectedIsOnlyFoundByName(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.only()
	for _, k := range b.m.knobs(b.m.T) {
		if slices.Contains([]string{setMarks, setDelegates, setTrusted, "all", "voice", "learn"}, k.id) {
			t.Errorf("%s shows with nothing connected", k.id)
		}
	}
	for _, app := range []desk.App{desk.Lark, desk.WeChat, desk.Slack, desk.Telegram} {
		for _, tag := range words.Tags {
			got := b.m.sought(words.For(tag).Net.Apps[string(app)])
			if !slices.ContainsFunc(got, func(k knob) bool { return k.id == "app "+string(app) && k.on == setLinks }) {
				t.Errorf("%s: %s is not found", tag, app)
			}
		}
	}
	b.has(b.m.T.Shelves.Unlinked)
}

// What is wrong is said on the first page.
func TestTroubleOnTheFirstPage(t *testing.T) {
	b := everything(t)
	b.turn("")
	w := b.m.T
	b.alter(func(x *desk.Snapshot) {
		x.Apps = slices.Clone(x.Apps)
		for i := range x.Apps {
			if x.Apps[i].App == desk.WeChat {
				x.Apps[i].Connected, x.Apps[i].State = true, "signin"
			}
		}
	})
	b.settle()
	b.has(w.Shelves.SignIn(w.Net.Apps["wechat"]))
	b.m.Permitted(map[string]string{Notices: "granted", Terminals: "denied"})
	b.settle()
	b.has(w.Shelves.Denied(w.Permits.Names[Terminals]))
	b.alter(func(x *desk.Snapshot) { x.Update = &desk.Update{Latest: "9.0.0", Failed: true}; x.Version = "0.80.0" })
	b.settle()
	b.has(w.Update.Failed)
	b.alter(func(x *desk.Snapshot) { x.Backup = &desk.Backup{Failed: true} })
	b.settle()
	b.has(w.Backup.Failed)
	b.alter(func(x *desk.Snapshot) { x.AI = &desk.AI{} })
	b.settle()
	if at := b.m.stands(setAI); !at.bad {
		t.Errorf("no AI, and it says %q", at.text)
	}
}

// No page is longer than a screen and a half. The lists of rules and of people
// are as long as they are.
func TestNoPageIsLong(t *testing.T) {
	b := everything(t)
	for _, tag := range words.Tags {
		b.speak(tag)
		for _, x := range shelves() {
			if x.id == setRules {
				continue
			}
			tt := ui.NewTester(func() { ui.Column().Children(func() { x.draw(b.m) }) }, 800, 6000)
			b.settle()
			tt.Frame()
			low := float32(0)
			for _, s := range tt.Texts() {
				if r, ok := tt.Find(s); ok {
					low = max(low, r.Y+r.H)
				}
			}
			t.Logf("%s %s: %.0f", tag, x.id, low)
			if low > 1.5*720 {
				t.Errorf("%s: %s is %.0f high", tag, x.id, low)
			}
			tt.Close()
		}
	}
}

// Every page in every language.
func TestShelvesInEveryLanguage(t *testing.T) {
	for _, tag := range words.Tags {
		b := everything(t)
		b.speak(tag)
		for _, x := range append([]shelf{{}}, shelves()...) {
			b.turn(x.id)
			if u := b.tt.Untracked(); len(u) > 0 {
				t.Errorf("%s %s: read once and never again: %v", tag, x.id, u)
			}
			if f := b.foreign(tag); tag != "zh-Hans" && len(f) > 0 {
				t.Errorf("%s %s: in Chinese: %q", tag, x.id, f)
			}
		}
	}
}

// A phone has the same groups, with what is there.
func TestShelvesElsewhere(t *testing.T) {
	p := phone(t, demo.Normal, pageSettings, "zh-Hans", Remote{})
	n := p.m.T.Shelves.Names
	p.has(n[setGeneral], n[setTrust], n[setDevices], n[setAbout])
	for _, id := range []string{setLinks, setAI} {
		if p.tt.HasExactText(n[id]) {
			t.Errorf("a phone has %s", id)
		}
	}
	for _, x := range shelves() {
		if x.in == "" && p.m.has(x.id) {
			p.turn(x.id)
			if u := p.tt.Untracked(); len(u) > 0 {
				t.Errorf("%s: %v", x.id, u)
			}
			if p.tt.HasText(p.m.T.Support.Title) {
				t.Error("a phone asks for money")
			}
		}
	}
}

func TestShelvesOfAnotherMac(t *testing.T) {
	b, _ := several(t, demo.Normal, "zh-Hans", demo.Normal)
	n := b.m.T.Shelves.Names
	b.m.see("a")
	far := b.m.fars["a"].m
	far.Go(pageSettings)
	b.settle()
	b.has(n[setDevices], n[setAbout])
	if far.has(setGeneral) || far.has(setAI) {
		t.Error("settings of the other Mac that cannot be set from here")
	}
	far.enter(setDevices)
	b.settle()
	b.has(b.m.T.Macs.Part)
}

// One that allows everything has all groups, without what is done sitting at it.
func TestShelvesOfAWholeMac(t *testing.T) {
	b, x := several(t, demo.Normal, "zh-Hans", demo.Normal)
	_ = x.edit(func() { x.list[0].Scope = pair.Everything })
	b.settle()
	b.m.see("a")
	b.settle()
	far := b.m.fars["a"].m
	far.Go(pageSettings)
	b.settle()
	for _, s := range shelves() {
		if s.in == "" && !far.has(s.id) {
			t.Errorf("nothing under %s", s.id)
		}
	}
	for _, id := range []string{setPermits, "language", "place", "try", "let", "support", "update"} {
		if far.has(id) || slices.ContainsFunc(far.knobs(far.T), func(k knob) bool { return k.id == id }) {
			t.Errorf("%s is only for the Mac itself", id)
		}
	}
	var drawn []string
	stood = func(id string) { drawn = append(drawn, id) }
	defer func() { stood = func(string) {} }()
	for _, s := range shelves() {
		if !far.has(s.id) {
			continue
		}
		drawn = nil
		far.Go(pageSettings)
		far.enter(s.id)
		b.settle()
		for _, id := range drawn {
			if !slices.ContainsFunc(far.knobs(far.T), func(k knob) bool { return k.id == id && k.on == s.id }) {
				t.Errorf("%s shows %s, which the search does not know there", s.id, id)
			}
		}
		if u := b.tt.Untracked(); len(u) > 0 {
			t.Errorf("%s: %v", s.id, u)
		}
	}
}

// The window about supporting it opens only by a press. Chinese starts with the
// codes, the others with a card, and both have both.
func TestSupport(t *testing.T) {
	var went []string
	old := openLink
	openLink = func(url string) { went = append(went, url) }
	defer func() { openLink = old }()
	for _, tag := range words.Tags {
		b := everything(t)
		b.speak(tag)
		w := b.m.T.Support
		for _, page := range []string{pageHome, pageSettings, pageDaily} {
			b.m.Go(page)
			b.settle()
			if b.tt.HasText(w.Title) {
				t.Errorf("%s: %s speaks of it", tag, page)
			}
		}
		b.turn(setAbout)
		b.click(w.Title)
		b.has(w.Say)
		if tag != "zh-Hans" {
			b.has(w.CardSub)
			b.click(w.Codes)
		}
		b.has(w.WeChat, w.Ali)
		b.click(w.Cards)
		b.click(w.Card)
		b.click(w.Codes)
		b.click(b.m.T.Update.Close)
		if b.tt.HasText(w.Say) {
			t.Errorf("%s: does not close", tag)
		}
	}
	if len(went) != 4 || went[0] != sponsors {
		t.Errorf("%q", went)
	}
}

// Every "Settings > X" that the app says begins with one of the groups.
func TestWaysBeginWithAGroup(t *testing.T) {
	files, _ := filepath.Glob("../words/*.go")
	for _, root := range []string{"../../src", "../../docs", "../../site", "../../README.md", "../../README.zh-CN.md", "../README.md"} {
		_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err == nil && !d.IsDir() && slices.Contains([]string{".ts", ".md"}, filepath.Ext(path)) && !strings.Contains(filepath.ToSlash(path), "/releases/") {
				files = append(files, path)
			}
			return nil
		})
	}
	n := 0
	for _, path := range files {
		src, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		for _, x := range waysIn(string(src)) {
			if slices.ContainsFunc([]string{"辅助功能", "Accessibility", "アクセシビリティ", "Accesibilidad"}, func(own string) bool { return strings.HasPrefix(x, own) }) {
				continue // the settings of the iPhone
			}
			n++
			if !slices.ContainsFunc(words.Tags, func(tag string) bool {
				for _, name := range words.For(tag).Shelves.Names {
					if strings.HasPrefix(x, name) {
						return true
					}
				}
				return false
			}) {
				t.Errorf("%s: %q", path, x)
			}
		}
	}
	if n < 20 {
		t.Errorf("found only %d", n)
	}
}

var wayPattern = regexp.MustCompile(`(.{0,30})(\bSettings|Ajustes|设置|設定|설정)\**\s*(?:>|→|&gt;)\s+\**([^\n]{3,60})`)

// waysIn are the places that a text names in the settings of Shikigami. Those of
// macOS, Rex, Telegram, WhatsApp and a phone are others.
func waysIn(text string) (out []string) {
	for _, m := range wayPattern.FindAllStringSubmatch(text, -1) {
		if slices.ContainsFunc([]string{"System ", "系统", "システム", "Rex", "Telegram", "WhatsApp"}, func(x string) bool { return strings.Contains(m[1], x) }) ||
			slices.ContainsFunc([]string{"General > Client Info", "Linked devices", "已关联的设备", "リンク済みデバイス", "Dispositivos vinculados", "..."}, func(x string) bool { return strings.HasPrefix(m[3], x) }) {
			continue
		}
		out = append(out, m[3])
	}
	return out
}

// SHOTS=dir draws them, to look at.
func TestShelfShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, tag := range words.Tags {
		for _, dark := range []bool{false, true} {
			for _, wide := range []float32{1080, 860} {
				b := everything(t)
				b.speak(tag)
				b.tt.Close()
				b.tt = ui.NewTester(b.m.Main, wide, 760)
				b.tt.SetDark(dark)
				name := "-" + tag + map[bool]string{true: "-dark"}[dark] + map[float32]string{860: "-narrow"}[wide] + ".png"
				save := func(what string) {
					b.settle()
					b.tt.Advance(time.Second)
					shoot(t, filepath.Join(dir, "set-"+what+name), b.tt.Image())
				}
				for _, x := range append([]shelf{{}}, shelves()...) {
					b.turn(x.id)
					save(map[bool]string{true: "home", false: x.id}[x.id == ""])
				}
				b.turn("")
				b.click(b.m.T.Shelves.Find)
				b.tt.Type(map[string]string{"zh-Hans": "微信", "en": "quiet", "ja": "通知", "es": "copia"}[tag])
				save("search")
				b.turn(setAbout)
				b.m.supporting.Set(true)
				save("support")
				b.m.supporting.Set(false)
				b.m.toSetting("quiet")
				b.settle()
				shoot(t, filepath.Join(dir, "set-led"+name), b.tt.Image())
			}
		}
	}
}
