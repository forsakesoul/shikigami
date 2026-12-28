package view

import (
	"image/png"
	"os"
	"slices"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

func (b *bench) known(id string) desk.Known {
	return find(b.m.web().People, func(k desk.Known) bool { return k.ID == id })
}

func TestGraph(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.has("我", "林知夏", "顾北辰", "苏木", "实线是直接认识，虚线是通过别人认识。点一个人看资料。")
	b.click("生活")
	if b.tt.HasText("顾北辰") || !b.tt.HasText("小满") {
		t.Errorf("private life shows %q", b.tt.Texts())
	}
	b.click("林知夏")
	b.has("直接认识", "后端负责人", "大学同学", "只用在这一边，不会带到工作里", "账号")
}

// What is noted is changed with a click, and taken back with another.
func TestChangeAndUndo(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	var toast ui.Toast
	b.m.say = func(x ui.Toast) { toast = x }
	b.click("顾北辰")
	b.click("语气 先说结论，简短稳重")
	if err := b.tt.ChooseMenuItem("礼貌，把话说完整"); err != nil {
		t.Fatal(err)
	}
	b.settle()
	if got := b.known("p2").Side("p2").Of("tone").Text; got != "polite" || toast.Action != b.m.T.Undo || toast.Action == "" {
		t.Fatal(got)
	}
	toast.OnAction()
	b.settle()
	if got := b.known("p2").Side("p2").Of("tone").Text; got != "brief" {
		t.Fatal(got)
	}
}

// A guess is confirmed as it is.
func TestConfirmGuess(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("白鹭")
	b.click("没错 职位")
	if p := b.known("p4").Side("p4").Of("title"); !p.Sure || p.Text != "前端工程师" {
		t.Fatalf("%+v", p)
	}
}

func TestUnlink(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("林知夏")
	b.click("拆开 微信")
	if n := len(b.known("p1").Sides); n != 1 || b.known("wechat:p1w").ID == "" {
		t.Fatal(n)
	}
}

func TestTogether(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("名单")
	b.click("一起改 白鹭")
	b.click("一起改 沈砚")
	b.has("选了 2 人")
}

func TestOrg(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("组织架构")
	b.has("顾北辰", "江迟", "白鹭", "还不知道归谁")
	var line []string
	for _, x := range tree(b.m.web().People, "?") {
		if x.id != "" && x.depth > 0 {
			line = append(line, x.id)
		}
	}
	if !slices.Contains(line, "p1") || !slices.Contains(line, "p4") {
		t.Error(line)
	}
}

// Two who are each other's boss do not go round for ever.
func TestOrgLoop(t *testing.T) {
	who := func(id, boss string) desk.Known {
		return desk.Known{ID: id, Sides: []desk.Side{{App: "lark", Key: id, Parts: []desk.Part{{What: "boss", Text: boss, To: boss}}}}}
	}
	if got := tree([]desk.Known{who("a", "b"), who("b", "a")}, "?"); len(got) != 2 {
		t.Error(got)
	}
}

// Nobody covers anybody, however many there are.
func TestPlaces(t *testing.T) {
	var people []desk.Known
	for i := range 60 {
		people = append(people, desk.Known{ID: itoa(i), Degree: 1 + i%2})
	}
	spots, left := places(people)
	if len(spots) != inner+outer || left != 60-inner-outer {
		t.Fatal(len(spots), left)
	}
	const w, h = 548, graphHeight // beside a card in the smallest usual window
	for i, a := range spots {
		for _, b := range spots[:i] {
			if dx, dy := (a.x-b.x)*w/100, (a.y-b.y)*h/100; dx*dx < 40*40 && dy*dy < 40*40 {
				t.Errorf("%s and %s are %.0f, %.0f apart", a.k.ID, b.k.ID, dx, dy)
			}
		}
	}
}

// An older service has only the list.
func TestPeopleBefore(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	x := b.m.snap.Peek()
	x.Net = nil
	b.m.snap.Set(x)
	b.settle()
	b.has("人", "标签规则", "林知夏")
}

// SHOTS=dir draws the page, to look at.
func TestShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, x := range []struct {
		name, lang string
		tab, w     int
		who        string
	}{{"graph", "zh-Hans", 0, 1120, ""}, {"card", "zh-Hans", 0, 1120, "p1"}, {"narrow", "en", 0, 860, "p4"}, {"list", "ja", 1, 1120, "p2"}, {"org", "es", 2, 1120, ""}, {"fans", "zh-Hans", 0, 1120, ""}, {"sessions", "zh-Hans", 3, 1120, ""}, {"sources", "zh-Hans", 4, 1120, ""}, {"sources-es", "es", 4, 860, ""}} {
		page := pagePeople
		if x.name == "fans" {
			page = pageDouyin
		}
		b := open(t, demo.Normal, page)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.peopleTab.Set(x.tab)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), 860)
		b.settle()
		if x.who != "" {
			b.click(b.known(x.who).Name)
		}
		f, err := os.Create(dir + "/" + x.name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, b.tt.Image())
		_ = f.Close()
	}
}
