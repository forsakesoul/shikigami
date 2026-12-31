package view

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// inPlace are the titles of the rules of a place, with who they are from.
func (b *bench) inPlace(place string) map[string]string {
	out := map[string]string{}
	for _, r := range ui.Untrack(b.m.inForce) {
		if r.place == place {
			out[r.title] = r.from
		}
	}
	return out
}

// The page lists what the other pages have, says who each is from, and takes
// it back there.
func TestRulesInForce(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 6000)
	b.settle()
	w := b.m.T.InForce
	b.d.Allow("c2", "对账脚本", "改测试环境", "net.md#VPN", "只报结论")
	b.d.Loosen("c1", "对账脚本", "回短一点")
	b.settle()
	b.click(w.Title)
	b.has(b.m.T.FreeHand, b.m.T.TrustAll, b.m.T.Allowed.Mandate, "crew", w.Decides("林知夏, "+b.m.chatOf("c4").Name), "回短一点", w.Hour(30), w.From["user"])
	// Defaults are counted, and show only when asked for.
	if b.tt.HasText(w.Quiet) {
		t.Error("shows a default")
	}
	hidden := ""
	for _, x := range b.tt.Texts() {
		if strings.HasPrefix(x, w.From["default"]) && strings.HasSuffix(x, w.Off) {
			hidden = x
		}
	}
	b.click(hidden)
	b.has(w.Quiet)
	// The user's own chat rule is theirs, the session's is the session's.
	if got := b.inPlace("chat:c1"); got["回短一点"] != "session" || got[w.Hour(30)] == "" {
		t.Errorf("%v", got)
	}
	if got := b.inPlace("chat:c2"); got[b.m.T.Allowed.Acks] != "session" || got[b.m.T.Allowed.Results(5)] != "user" || got[b.m.T.Tune.Careful] != "user" {
		t.Errorf("%v", got)
	}
	b.click(b.m.T.Origin.Back + " 回短一点")
	if c := b.m.chatOf("c1"); c.Wish != nil && *c.Wish != "" || b.tt.HasText("回短一点") {
		t.Errorf("still there: %+v", c.Wish)
	}
	b.click(b.m.T.Allowed.End + " " + b.m.T.Allowed.Mandate)
	if b.tt.HasText(b.m.T.Allowed.Mandate) || len(b.m.snap.Peek().Allowed) != 3 {
		t.Error("not taken back")
	}
	b.click(b.m.T.Origin.Back + " " + b.m.T.FreeHand)
	if b.m.snap.Peek().Free.On {
		t.Error("still on")
	}
	// A press on a rule leads to where it is set.
	b.click(b.m.chatOf("c2").Name + " " + b.m.T.Tune.Careful)
	b.has(b.m.T.Tune.Title(b.m.chatOf("c2").Name))
}

// Search, scope and origin narrow it down.
func TestRulesFilter(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 6000)
	b.settle()
	b.d.Loosen("c1", "对账脚本", "回短一点")
	b.settle()
	w := b.m.T.InForce
	b.click(w.Title)
	b.click(w.Scopes[inChat])
	if b.tt.HasText(b.m.T.FreeHand) {
		t.Error("a rule for everything stands among the chats")
	}
	b.has("回短一点")
	b.click(w.Scopes[ofPerson])
	if b.tt.HasText("回短一点") {
		t.Error("a rule of a chat stands among the people")
	}
	b.click(w.Scopes[0])
	b.click(w.Find)
	b.tt.Type("回短")
	b.settle()
	b.has("回短一点")
	if b.tt.HasText(b.m.T.FreeHand) {
		t.Error("the search leaves the rest")
	}
	b.tt.Type("没有这个")
	b.settle()
	b.has(w.None)
}

// What the AI learned of somebody can be confirmed or denied, as on the card.
func TestRulesOfPerson(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt.Close() // it would take the card for itself
	b.tt = ui.NewTester(b.m.Main, 1080, 6000)
	b.settle()
	guess := find(ui.Untrack(b.m.inForce), func(r inForce) bool { return r.where == ofPerson && r.keep != nil })
	if guess.place == "" {
		t.Fatal("no guess to look at")
	}
	b.m.showRules(guess.place)
	b.settle()
	b.has(guess.name, guess.title, b.m.T.InForce.Whole)
	if b.tt.HasText(b.m.T.FreeHand) {
		t.Error("shows more than the person")
	}
	b.click(b.m.T.InForce.Right + " " + guess.title)
	if got := b.inPlace(guess.place)[guess.title]; got != "user" {
		t.Errorf("from %q", got)
	}
	b.click(b.m.T.Origin.Back + " " + guess.title)
	if _, there := b.inPlace(guess.place)[guess.title]; there {
		t.Error("still there")
	}
	b.m.showRules("")
	b.settle()
	// A press leads to the card, which leads back.
	other := find(ui.Untrack(b.m.inForce), func(r inForce) bool { return r.where == ofPerson && r.sub != b.m.T.TrustSection })
	b.click(other.name + " " + other.title)
	if b.m.page.Peek() != pagePeople {
		t.Fatal("not on the page of people")
	}
	b.click(b.m.T.Recall.Rest)
	b.click(b.m.T.InForce.Here(ui.Untrack(func() int { return b.m.rulesHere(other.place) })))
	b.has(other.name, other.title, b.m.T.InForce.Whole)
}

// The panel of a chat and the search lead to the rules.
func TestRulesFromElsewhere(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.tt = ui.NewTester(b.m.Main, 1080, 2400)
	b.settle()
	w := b.m.T.InForce
	b.d.Loosen("c1", "对账脚本", "回短一点")
	b.settle()
	b.tune("c1")
	b.click(w.Here(ui.Untrack(func() int { return b.m.rulesHere("chat:c1") })))
	if b.m.page.Peek() != pageSettings || b.m.tuning.Peek() != nil {
		t.Fatal("not there")
	}
	b.has("回短一点", b.m.chatOf("c1").Name, w.Whole)
	b.click(w.Whole)
	b.has(b.m.T.FreeHand)
	b.m.Go(pageHome)
	b.m.Find()
	b.settle()
	b.tt.Type("回短一点")
	b.settle()
	b.has("回短一点")
	b.m.finding.Open.Set(false)
	b.m.Go(pageSettings)
	b.settle()
	b.has(b.m.T.Appearance) // the settings, not the page left open before
}

// With hundreds of people a part shows first, and a press shows the rest.
func TestManyRules(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.tt = ui.NewTester(b.m.Main, 1080, 12000)
	b.settle()
	b.alter(func(x *desk.Snapshot) {
		net := *x.Net
		net.People = nil
		for i := range 300 {
			net.People = append(net.People, desk.Known{ID: "x" + itoa(i), Name: "人" + itoa(i), Sides: []desk.Side{{App: "lark", Key: "x" + itoa(i), Parts: []desk.Part{{What: "tone", Text: "brief", Sure: true, By: "said"}}}}})
		}
		x.Net, x.Chats, x.Trusts, x.Except = &net, nil, nil, nil
	})
	b.m.showRules("")
	b.settle()
	w := b.m.T.InForce
	began := time.Now()
	ui.Untrack(b.m.inForce)
	if d := time.Since(began); d > 200*time.Millisecond {
		t.Errorf("listing took %v", d)
	}
	if b.tt.HasText("人290") {
		t.Error("all of them at once")
	}
	b.click(w.More(300 + 1 - placesAtOnce)) // and what holds everywhere
}

func TestRulesShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang, place string
		dark              bool
	}{{"rules", "zh-Hans", "", false}, {"rules-dark", "zh-Hans", "", true}, {"rules-es", "es", "", false}, {"rules-en", "en", "", false}, {"rules-ja", "ja", "", false}, {"rules-chat", "zh-Hans", "chat:c2", false}, {"rules-set", "zh-Hans", "-", false}, {"rules-tune", "zh-Hans", "+", false}, {"rules-nomore", "zh-Hans", "nomore", false}, {"rules-tools", "zh-Hans", "tools", false}, {"rules-tools-es", "es", "tools", false}, {"rules-set-ja", "ja", "-", false}} {
		b := open(t, demo.Normal, pageSettings)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.settle()
		b.tt = ui.NewTester(b.m.Main, 1080, 1700)
		b.tt.SetDark(x.dark)
		b.settle()
		who, job, wish, short := "Payments", "Change the test environment", "Results only", "Keep it short"
		if x.lang == "zh-Hans" {
			who, job, wish, short = "对账脚本", "改测试环境的配置，跑通对账", "只报结论，别聊价格", "回短一点"
		}
		b.d.Allow("c2", who, job, "net.md#VPN", wish)
		b.d.Loosen("c1", who, short)
		b.settle()
		switch x.place {
		case "-":
		case "tools":
			b.m.Go(pageTools)
			b.settle()
			b.tt.Close()
			b.tt = ui.NewTester(b.m.Main, 1080, 4600)
		case "nomore":
			b.m.toLearning()
			b.settle()
			b.click(b.m.T.Learn.See + " " + b.m.T.NoMore.Title)
		case "+":
			c := b.m.chatOf("c1")
			b.m.Go(pageChats)
			b.m.tuning.Set(&c)
		default:
			b.m.showRules(x.place)
		}
		b.settle()
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}
