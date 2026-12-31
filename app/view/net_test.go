package view

import (
	"context"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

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
	b.has("我", "林知夏", "顾北辰", "苏木", "生活", "常聊 · 近 30 天 8 天以上", "聊过", "没聊过")
	b.click("生活")
	if b.tt.HasText("顾北辰") || !b.tt.HasText("小满") {
		t.Errorf("private life shows %q", b.tt.Texts())
	}
	b.click("林知夏")
	b.has("近 30 天私聊了 20 天，上次是", "后端负责人", "大学同学")
	b.click(b.m.T.Recall.Rest)
	b.has("工作聊天里不提生活里的事，反过来也一样", "账号")
}

// What is noted is changed with a click, and taken back with another.
func TestChangeAndUndo(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("顾北辰")
	b.click("语气 先说结论，简短稳重")
	b.click("礼貌，把话说完整")
	if got := b.known("p2").Side("p2").Of("tone").Text; got != "polite" {
		t.Fatal(got)
	}
	b.has("记下了")
	b.click(b.m.T.Undo)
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

// What somebody takes care of is changed where it stands, and taken back.
func TestChangeDuty(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 2400) // the card is long
	b.settle()
	b.click("林知夏")
	is := func() desk.Duty { return b.known("p1").Sides[0].Duties[0] }
	was := is().Text
	b.click("负责 " + was)
	b.click(b.m.T.Net.Clear + " " + was)
	if n := len(b.known("p1").Sides[0].Duties); n != 0 {
		t.Fatal(n)
	}
	b.click(b.m.T.Undo)
	if x := is(); x.Text != was || !x.Sure {
		t.Fatalf("%+v", x)
	}
}

// What a guess rests on is said beside it, one that led to nothing too, and
// one click makes it the user's word.
func TestRelation(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 2400) // the card is long
	b.settle()
	n := b.m.T.Net
	at := b.known("wechat:o8").Sides[0].Of("relation")
	b.click(n.List) // hardly known, and so not in the graph
	b.click("阿澈")
	b.click(n.Parts["relation"] + " " + at.Text)
	b.has(at.Text, b.m.T.Recall.Likely, dotted(b.m.T.Guess, at.Why.Days[0][5:], n.Signs["hobby"]+n.And+n.Signs["daily"]))
	b.click(n.Confirm + " " + n.Parts["relation"])
	if x := b.known("wechat:o8").Sides[0].Of("relation"); !x.Sure || x.Text != at.Text {
		t.Fatalf("%+v", x)
	}
	w := &webbing{Model: b.m}
	if x := w.grounds(desk.Part{Text: "表哥", Kind: "family", Sure: true, By: "said"}); x != "家人亲戚 · 你说的" {
		t.Error(x)
	}
	if x := w.grounds(desk.Part{Text: "同事", Kind: "colleague", By: "company"}); x != b.m.T.Guess+" · 和飞书里是同一个人" {
		t.Error(x)
	}
}

// Private life is grouped by what people are, colleagues and former ones too,
// and by how much one talks to them where nothing is known of that.
func TestByRelation(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	n := b.m.T.Net
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.People = slices.Clone(x.People)
		for i, kind := range []string{"former", "colleague", "", "colleague"} {
			key := "wechat:k" + itoa(i)
			x.People = append(x.People, desk.Known{ID: key, Name: "旧友" + itoa(i), Talk: talk(1 + i%3), Sides: []desk.Side{{Circle: desk.Life, App: "wechat", Key: key, Parts: []desk.Part{{What: "relation", Text: n.Relates[kind], Kind: kind}}}}})
		}
		s.Net = &x
	})
	b.click(n.Life)
	b.click(n.List)
	b.has(n.Relates["family"], n.Relates["friend"], n.Relates["colleague"], n.Relates["former"], n.NoKind)
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.People = []desk.Known{{ID: "wechat:k", Name: "旧友", Talk: talk(1), Sides: []desk.Side{{Circle: desk.Life, App: "wechat", Key: "wechat:k"}}}}
		s.Net = &x
	})
	b.has(n.OftenIs(b.m.web().Counted.Often))
}

func TestUnlink(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 3400) // the card is long
	b.settle()
	b.click("林知夏")
	b.click(b.m.T.Recall.Rest)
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
	for _, x := range tree(b.m.web().People, nil, "?") {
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
	if got := tree([]desk.Known{who("a", "b"), who("b", "a")}, nil, "?"); len(got) != 2 {
		t.Error(got)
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

// One line says where the reading stands, and leads to what can be done about it.
func TestReading(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	w, l, now := b.m.T, b.m.T.Learn, time.Now()
	set := func(f desk.Fault, all ...desk.Reading) {
		b.alter(func(s *desk.Snapshot) {
			n := *s.Net
			n.Readings = all
			s.Net, s.Fault, s.Learning = &n, f, desk.Learning{On: len(all) > 0 && all[0].On}
		})
		b.settle()
	}
	lark := func(state, why string) desk.Reading {
		return desk.Reading{App: desk.Lark, On: true, State: state, Why: why}
	}
	set(desk.NoFault, desk.Reading{App: desk.Lark, State: "off", Why: "never"})
	b.has(w.Net.ReadAll)
	b.click(w.Net.ReadAll)
	b.has("Claude Code")
	b.click(w.Cancel)
	read, wechat := lark("read", ""), desk.Reading{App: desk.WeChat, On: true, State: "read", Done: 36, Total: 210, Of: "chats"}
	read.Done, read.Total, read.Of = 128, 342, "chats"
	set(desk.NoFault, read, wechat)
	// What is counted comes first, by the name of the app.
	b.click(l.Counting(w.Net.Apps["wechat"], 37, 210))
	if b.m.peopleTab.Peek() != 4 {
		t.Fatal("leads nowhere")
	}
	for _, x := range []string{"quota", "model", "signin", "key", "net", "start", "old", "failed"} {
		set(desk.NoFault, lark("off", x))
		b.has(words.Named(w.Net.Troubles[x], "Claude Code"), w.Net.TryAgain)
	}
	done := lark("done", "")
	done.Last = now
	set(desk.LarkOffline, done)
	b.has(w.Net.Troubles["lark"], w.FaultFix[desk.LarkOffline])
	set(desk.NoFault, done)
	b.has(dotted(l.States["done"], l.Total(b.m.at(now))))
}

// staffed is a company of three levels, partly known and partly guessed.
func staffed(x *desk.Snapshot) {
	n := *x.Net
	names := strings.Fields("陶子衿 薛灵犀 叶知秋 尹长歌 方砚秋 姜晚舟 柯以宁 黎见山 倪初晴 潘若溪 秦未央 邵云深 郑予安 赵青梧 张北海 詹月白 俞伯安 狄青禾 岑书白 安若素 任清越 郭南星 岳临风 莫听雨")
	teams := []string{"海棠组", "银杏组", "白桦组"}
	key := func(i int) string { return "z" + itoa(i) }
	n.People, n.Me = nil, []desk.Part{{What: "team", Text: teams[0], Sure: true, By: "said"}, {What: "boss", Text: names[1], To: key(1), Sure: true, By: "said"}}
	n.Asks, n.Org = nil, desk.Org{Top: key(0), Likely: map[string][]desk.Likely{}}
	asks := map[string][]string{}
	for i, name := range names {
		k := desk.Known{ID: key(i), Name: name, Groups: i%4 + 1, Talk: talk(1 + i%3)}
		side := desk.Side{Circle: desk.Work, App: "lark", Key: key(i), Name: name}
		add := func(what, text, to string, sure bool) {
			by := "said"
			if !sure {
				by = "chart"
			}
			side.Parts = append(side.Parts, desk.Part{What: what, Text: text, To: to, Sure: sure, By: by})
		}
		switch {
		case i == 0:
			k.Lead = 3
			add("title", "技术总监", "", true)
		case i < 4:
			k.Lead = 2
			add("title", []string{"", "后端负责人", "测试主管", "设计组长"}[i], "", true)
			add("team", teams[i-1], "", true)
			add("boss", names[0], key(0), i < 3)
		case i < 21:
			t := i % 3
			add("team", teams[t], "", true)
			add("boss", names[t+1], key(t+1), i < 8)
			if i >= 8 {
				asks[teams[t]] = append(asks[teams[t]], key(i))
			}
		default:
			n.Org.Likely[key(i)] = []desk.Likely{{To: key(i%3 + 1), Why: "many", N: 6}, {To: key(0), Why: "many", N: 3}, {To: key((i+1)%3 + 1), Why: "title"}}
		}
		k.Sides, k.Accounts = []desk.Side{side}, []desk.Handle{{Key: key(i), App: "lark", Name: name, By: "main"}}
		n.People = append(n.People, k)
	}
	n.Org.Likely[key(9)] = []desk.Likely{{To: key(1), Why: "team", N: 2}, {To: key(0), Why: "many", N: 3}, {To: key(2), Why: "title"}}
	for i, team := range teams {
		n.Org.Asks = append(n.Org.Asks, desk.Settle{Boss: key(i + 1), Team: team, Keys: asks[team]})
	}
	x.Net = &n
}

// The organisation has levels, and one yes is enough for several.
func TestStaff(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.alter(staffed)
	b.settle()
	w := b.m.T.Net
	rows := tree(b.m.web().People, b.m.web().Me, "?")
	if rows[0].id != "z0" || rows[0].depth != 0 || rows[1].depth != 1 || rows[2].depth != 2 {
		t.Errorf("no levels: %+v", rows[:3])
	}
	if last := rows[len(rows)-1]; !last.free {
		t.Errorf("who has no place is not last: %+v", last)
	}
	b.click(w.Org)
	b.has("海棠组的", w.AllRight, w.NotAll)
	b.click(w.NotAll)
	b.has(w.SettleN(len(b.m.web().Org.Asks[0].Keys)))
	b2 := open(t, demo.Normal, pagePeople)
	b2.click(w.Org)
	b2.click(w.AllRight)
	b2.settle()
	if p := b2.m.owner("o1").Side("o1").Of("boss"); p.To != "p1" || !p.Sure {
		t.Errorf("not settled: %+v", p)
	}
	if len(b2.m.web().Org.Asks) != 0 {
		t.Error("asked again")
	}
}

// Whoever a message waits for has the same picture as everywhere.
func TestSamePicture(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	m := b.m
	if m.pictureOf("p1") == "" || m.pictureOf("p1") != m.pictureOf(find(m.snap.Get().Chats, func(c desk.Chat) bool { return c.Who == "p1" }).Who) {
		t.Error("another picture on another page")
	}
	if m.pictureOf("me") == "" {
		t.Error("no picture of the user")
	}
}

// What the user calls somebody is one thing to them and another to others.
func TestNicknames(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	w := b.m.T.Net
	of := func(key, what string) desk.Part { return b.m.owner(key).Side(key).Of(what) }
	b.click("林知夏")
	b.has("当面叫", "知夏", "跟别人提起", "小林")
	b.click("跟别人提起 小林")
	b.click("跟别人提起 林姐") // one that was found earlier
	if p := of("p1", "mention"); p.Text != "林姐" || !p.Sure {
		t.Errorf("%+v", p)
	}
	b.click("当面叫 知夏")
	b.click("当面叫 " + w.NoNick)
	if p := of("p1", "call"); p.Text != "-" {
		t.Errorf("%+v", p)
	}
	b.has(w.NoNick)
}

func TestNicknameQuestions(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	w := b.m.T.Net
	b.click("不是 纪南风")
	b.has(w.WhoIs("小江"), "江迟", "苏木", w.Nobody)
	b.m.told.Set(told{which: desk.Which{Key: "p4", Name: "白鹭", Text: "小白"}})
	b.settle()
	b.has("白鹭 · " + w.WhichWay("小白"))
	b.click(w.ToOthers)
	if p := b.m.owner("p4").Side("p4").Of("mention"); p.Text != "小白" {
		t.Errorf("%+v", p)
	}
	if b.tt.HasText("白鹭 · " + w.WhichWay("小白")) {
		t.Error("asked again")
	}
	b.click(w.Nobody)
	if len(b.m.web().Nicks) != 0 {
		t.Error("asked again")
	}
}

// Only people with a name are offered, and with none left nothing is asked.
func TestNicknameOfNobody(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	ask := func(who ...string) {
		b.alter(func(s *desk.Snapshot) {
			n := *s.Net
			n.Asks, n.Nicks = nil, []desk.Nick{{Text: "小江", Who: who}}
			s.Net = &n
		})
		b.settle()
	}
	q := b.m.T.Net.WhoIs("小江")
	ask("p7", "gone")
	b.has(q, "江迟")
	if b.tt.HasText("gone") {
		t.Error("a key is offered")
	}
	ask("gone", "away")
	if b.tt.HasText(q) {
		t.Error("asked about nobody")
	}
}

// departed is the company after two have left: the leader of a team, with
// duties that nobody has now, and somebody of another team.
func departed(x *desk.Snapshot) {
	staffed(x)
	n := *x.Net
	day := time.Now().AddDate(0, 0, -1).Format("2006-01-02")
	n.Gone = map[string]string{"z1": day, "z8": day}
	n.Me = slices.Clone(n.Me[:1])
	var under []string
	for i := range n.People {
		k := &n.People[i]
		k.Left = n.Gone[k.ID]
		if k.Sides[0].Of("boss").To == "z1" && k.Left == "" {
			under = append(under, k.ID)
		}
		if k.ID == "z1" {
			k.Lead = 0
			k.Sides[0].Duties = []desk.Duty{{Text: "账务 · 对账接口", Sure: true}, {Text: "账务 · 发票", Sure: true}}
			k.Loose = &desk.Loose{IDs: []string{"f1", "f2"}, To: []string{"z4", "z6"}}
		}
	}
	n.Org.Asks = n.Org.Asks[1:]
	n.Org.Orphans = []desk.Orphans{{Boss: "z1", Keys: under, To: []string{"z0", "z3", "z2"}}}
	n.Web.Matters = []desk.Matter{{Chat: "c1", Name: "薛灵犀", Session: "s2", Kind: "waits", Who: "z1"}, {Chat: "c4", Name: "叶知秋", Session: "s2", Kind: "follows", Who: "z2"}}
	x.Net = &n
	x.Chats = slices.Clone(x.Chats)
	for i := range x.Chats {
		if x.Chats[i].Scope == desk.Person {
			x.Chats[i].Name, x.Chats[i].Who = "薛灵犀", "z1"
			break
		}
	}
}

// noting keeps the changes instead of making them.
type noting struct {
	desk.Service
	got *[]desk.Action
}

func (n noting) Note(_ context.Context, a desk.Action) (desk.Noted, error) {
	*n.got = append(*n.got, a)
	return desk.Noted{}, nil
}

// Who left is gray and says so, stands in no graph and no organisation, comes
// last in the list, and leaves one question behind.
func TestLeft(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	var got []desk.Action
	b.m.svc = noting{b.m.svc, &got}
	b.alter(departed)
	b.settle()
	w := b.m.T.Net
	if b.tt.HasText("薛灵犀") {
		t.Error("in the graph")
	}
	b.click(w.LeftN(2))
	b.has(w.Left, "薛灵犀")
	b.click("薛灵犀")
	b.has(w.LeftSeen(w.Day(1)), w.WhoNow(2), "账务 · 对账接口", "方砚秋")
	b.click(w.WhoNow(2) + " 方砚秋")
	if a := got[len(got)-1]; a.Do != desk.NoteHeir || a.ID != "f1,f2" || a.Person != "z4" {
		t.Errorf("%+v", a)
	}
	people := b.m.web().People
	for _, x := range tree(people, b.m.web().Me, "?") {
		if x.id == "z1" || x.id == "z8" {
			t.Errorf("%s has a place", x.id)
		}
		if x.id == "z6" && !x.lost {
			t.Errorf("not without a boss: %+v", x)
		}
	}
	b.click(w.Org)
	keys := b.m.web().Org.Orphans[0].Keys
	n := len(keys)
	b.has(w.OrphanAsk("薛灵犀", n), w.BossLeft, w.DontKnow)
	b.click("陶子衿")
	if a := got[len(got)-1]; a.Do != desk.NoteSettle || a.ID != strings.Join(keys, ",") || a.Person != "z0" {
		t.Errorf("%+v", a)
	}
	b.m.Go(pageChats)
	b.settle()
	b.has("薛灵犀", w.Left)
}

// A friend who left the company stays a friend.
func TestLeftFriend(t *testing.T) {
	k := desk.Known{ID: "a", Left: "2026-12-28", Sides: []desk.Side{{Circle: desk.Work, App: "lark", Key: "a"}, {Circle: desk.Life, App: "wechat", Key: "wechat:a"}}}
	got := staying([]desk.Known{k, {ID: "b", Left: "2026-12-28", Sides: k.Sides[:1]}})
	if len(got) != 1 || got[0].In(desk.Work) || !got[0].In(desk.Life) {
		t.Errorf("%+v", got)
	}
}

// Those of a WeChat group that was handed over: tied to each other by its name,
// and somebody known only from there can be left out, and taken back.
func TestPeopleOfAGroup(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	w := b.m.T.Net
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.People = slices.Clone(x.People)
		for i := range x.People {
			x.People[i].Seldom = false
		}
		s.Net = &x
	})
	if b.tt.HasExactText("周末徒步") {
		t.Error("the group shows before anybody is chosen")
	}
	b.click(b.m.owner("wechat:p6").Name)
	b.has("周末徒步")
	if b.tt.HasExactText(w.Drop) {
		t.Error("somebody the user noted things about can be left out")
	}
	name := b.m.owner("wechat:o8").Name
	b.click(name)
	b.click(b.m.T.Recall.Rest)
	b.has("周末徒步", w.Drop)
	b.click(w.Drop)
	b.has(w.Dropped)
	if b.m.owner("wechat:o8").ID != "" {
		t.Error("still there")
	}
	b.click(b.m.T.Undo)
	if b.m.owner("wechat:o8").ID == "" {
		t.Error("not taken back")
	}
}

// SHOTS=dir draws the page, to look at.
func TestShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	type shot struct {
		name, lang string
		tab, w, h  int
		who        string
		more       int // people on top of the usual ones
		dark       bool
	}
	for _, x := range []shot{
		{"graph", "zh-Hans", 0, 1320, 860, "", 0, false}, {"graph-dark", "zh-Hans", 0, 1320, 860, "", 0, true},
		{"card", "zh-Hans", 0, 1320, 860, "p1", 0, false}, {"room", "zh-Hans", 0, 1320, 860, "wechat:o8", 0, false}, {"room-dark", "zh-Hans", 0, 1320, 860, "wechat:o8", 0, true}, {"card-dark", "zh-Hans", 0, 1320, 860, "p1", 0, true},
		{"crowd", "zh-Hans", 0, 1320, 860, "", 30, false}, {"crowd-card", "zh-Hans", 0, 1320, 860, "m4", 30, false},
		{"crowd-dark", "zh-Hans", 0, 1320, 860, "", 30, true},
		{"life-graph", "zh-Hans", 0, 1320, 860, "", 138, false}, {"life-graph-es", "es", 0, 1120, 860, "", 60, true}, {"life-list", "zh-Hans", 1, 1320, 860, "", 60, false},
		{"min", "zh-Hans", 0, 860, 560, "", 0, false}, {"min-card", "zh-Hans", 0, 860, 560, "p2", 0, false}, {"min-crowd", "zh-Hans", 0, 860, 560, "", 30, false},
		{"full", "zh-Hans", 0, 1728, 1080, "", 0, false}, {"full-crowd", "zh-Hans", 0, 1728, 1080, "", 30, false},
		{"list", "zh-Hans", 1, 1320, 860, "p2", 0, false}, {"list-dark", "zh-Hans", 1, 1320, 860, "", 0, true},
		{"org", "zh-Hans", 2, 1320, 860, "", 0, false}, {"org-es", "es", 2, 1120, 860, "p4", 0, false},
		{"sessions", "zh-Hans", 3, 1320, 860, "", 0, false}, {"sessions-dark", "zh-Hans", 3, 1320, 860, "", 0, true}, {"sessions-min", "es", 3, 860, 560, "", 0, false},
		{"sources", "zh-Hans", 4, 1120, 860, "", 0, false}, {"sources-es", "es", 4, 860, 860, "", 0, false}, {"graph-es", "es", 0, 1120, 860, "", 0, false},
		{"staff", "zh-Hans", 2, 1320, 1400, "", 0, false}, {"staff-dark", "zh-Hans", 2, 1320, 900, "", 0, true}, {"staff-some", "zh-Hans", 2, 1320, 700, "", 0, false}, {"staff-card", "zh-Hans", 2, 1320, 900, "z9", 0, false}, {"names", "zh-Hans", 0, 1320, 1060, "p1", 0, false}, {"names-dark", "zh-Hans", 0, 1320, 1060, "p1", 0, true}, {"names-ask", "zh-Hans", 0, 1320, 860, "", 0, false}, {"names-which", "zh-Hans", 0, 1320, 860, "", 0, false}, {"names-es", "es", 0, 1120, 1060, "p1", 0, false}, {"people40", "zh-Hans", 0, 1320, 860, "", 28, false}, {"people40-dark", "zh-Hans", 0, 1320, 860, "", 28, true}, {"people40-chain", "zh-Hans", 0, 1320, 860, "m12", 28, false}, {"people150", "zh-Hans", 0, 1728, 1080, "", 138, false}, {"people150-dark", "zh-Hans", 0, 1728, 1080, "", 138, true}, {"people150-small", "zh-Hans", 0, 1320, 860, "", 138, false}, {"staff-graph", "zh-Hans", 0, 1320, 860, "z9", 0, false}, {"staff-graph-dark", "zh-Hans", 0, 1320, 860, "z9", 0, true}, {"never", "zh-Hans", 0, 1320, 860, "o3", 0, false}, {"counting", "zh-Hans", 0, 1320, 860, "", 0, false}, {"count-off", "zh-Hans", 0, 1320, 860, "", 0, false}, {"home", "zh-Hans", 0, 1120, 1300, "", 0, false}, {"home-dark", "zh-Hans", 0, 1120, 900, "", 0, true}, {"chats", "zh-Hans", 0, 1120, 900, "", 0, false}, {"session-list", "zh-Hans", 3, 1320, 700, "", 0, false}, {"usual", "zh-Hans", 0, 1120, 760, "", 0, false}, {"left-graph", "zh-Hans", 0, 1320, 860, "", 0, false}, {"left-graph-dark", "zh-Hans", 0, 1320, 860, "", 0, true}, {"left-list", "zh-Hans", 0, 1320, 860, "", 0, false}, {"left-card", "zh-Hans", 0, 1320, 860, "", 0, false}, {"left-org", "zh-Hans", 2, 1320, 860, "", 0, false}, {"left-org-dark", "zh-Hans", 2, 1320, 860, "", 0, true}, {"left-org-es", "es", 2, 1120, 860, "", 0, false}, {"left-sessions", "zh-Hans", 3, 1320, 700, "", 0, false}, {"left-chats", "zh-Hans", 0, 1120, 700, "", 0, false}, {"read-off", "zh-Hans", 0, 1120, 700, "", 0, false}, {"read-busy", "zh-Hans", 0, 1120, 700, "", 0, false}, {"read-quota", "zh-Hans", 0, 1120, 700, "", 0, true},
	} {
		at := pagePeople
		if x.name == "home" || x.name == "home-dark" {
			at = pageHome
		} else if x.name == "chats" || x.name == "left-chats" {
			at = pageChats
		}
		if only := os.Getenv("ONLY"); only != "" && !strings.HasPrefix(x.name, only) {
			continue
		}
		b := open(t, demo.Normal, at)
		b.d.Speak(x.lang)
		b.m.Speak(words.For(x.lang))
		b.m.peopleTab.Set(x.tab)
		b.settle()
		b.tt = ui.NewTester(b.m.Main, float32(x.w), float32(x.h))
		b.tt.SetDark(x.dark)
		b.settle()
		if l, ok := map[string]desk.Learning{"read-off": {}, "read-busy": {On: true, Done: 4, Total: 20}, "read-quota": {On: true, Trouble: "quota"}}[x.name]; ok {
			b.alter(func(s *desk.Snapshot) { s.Learning = l })
			b.settle()
		}
		if x.more > 0 {
			b.alter(func(s *desk.Snapshot) { s.Net.People = append(slices.Clone(s.Net.People), crowded(x.more)...) })
			b.settle()
		}
		if x.name == "counting" || x.name == "count-off" {
			b.alter(func(s *desk.Snapshot) {
				n := *s.Net
				n.Counted.State, n.People = map[string]string{"counting": "counting", "count-off": "off"}[x.name], slices.Clone(n.People)
				for i := range n.People {
					n.People[i].Talk = nil
				}
				s.Net = &n
				s.Learning.On = x.name == "counting"
			})
			b.settle()
		}
		if strings.HasPrefix(x.name, "staff") {
			b.alter(staffed)
			b.settle()
			if x.name == "staff-some" {
				b.click(b.m.T.Net.NotAll)
				b.settle()
			}
		}
		if strings.HasPrefix(x.name, "left") {
			b.alter(departed)
			b.settle()
			if x.name == "left-list" || x.name == "left-card" {
				b.click(b.m.T.Net.LeftN(2))
				b.settle()
			}
			if x.name == "left-card" {
				b.click("薛灵犀")
			}
		}
		if x.name == "names-ask" {
			b.alter(func(s *desk.Snapshot) { n := *s.Net; n.Asks = nil; s.Net = &n })
			b.settle()
		}
		if x.name == "names-which" {
			b.m.told.Set(told{which: desk.Which{Key: "p4", Name: "白鹭", Text: "小白"}})
			b.settle()
		}
		if strings.HasPrefix(x.name, "life") {
			b.click(b.m.T.Net.Life)
			b.settle()
		}
		if x.name == "session-list" {
			b.click("列表")
		}
		if x.who != "" {
			b.click(b.known(x.who).Name)
			if x.name == "names" {
				b.click("跟别人提起 小林")
			}
			if x.name == "staff-card" {
				b.settle()
				b.click(b.m.T.Net.Parts["boss"] + " " + b.known(x.who).Side(x.who).Of("boss").Text)
			}
		}
		b.tt.Advance(time.Second)
		shoot(t, dir+"/"+x.name+".png", b.tt.Image())
	}
}

// talk is somebody in a ring.
func talk(ring int) *desk.Talk {
	if ring == 3 {
		return &desk.Talk{Ring: 3}
	}
	return &desk.Talk{Ring: ring, Days: 18 - 8*ring, Last: time.Now().AddDate(0, 0, 1-2*ring).Format("2006-01-02")}
}

// With hundreds of people the graph has whom the user talked to last, and a
// way to the others.
func TestManyPeople(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.alter(func(s *desk.Snapshot) { s.Net.People = hundreds(400) })
	b.settle()
	c, left := fit(b.m.web().People, "", 900, 640, false, func(int) float32 { return 90 }, func(int) string { return "" }, kindOf)
	if len(c.spots)+left != 400 || left == 0 {
		t.Fatal(len(c.spots), left)
	}
	in, last := map[string]bool{}, "9"
	for _, x := range c.spots {
		in[x.k.ID] = true
		if ringOf(x.k) == 2 {
			last = min(last, lastOf(x.k))
		}
	}
	for _, k := range b.m.web().People {
		if !in[k.ID] && lastOf(k) > last {
			t.Error(k.ID, "talked later than somebody who shows")
		}
	}
	more := ""
	for _, x := range b.tt.Texts() {
		if strings.HasPrefix(x, "还有 ") && strings.HasSuffix(x, " 人") {
			more = x
		}
	}
	if more == "" {
		t.Fatal("nobody tells of the others")
	}
	b.click(more)
	if b.m.peopleTab.Peek() != 1 {
		t.Error("not the list")
	}
}

// hundreds is what WeChat brings: many in private life, fewer at work.
func hundreds(n int) (out []desk.Known) {
	first, last := strings.Fields("安 岑 狄 方 郭 韩 姜 柯 黎 莫 倪 欧阳 潘 秦 任 邵 陶 温 薛 杨"), strings.Fields("若素 青禾 砚秋 南星 知遥 晚舟 以宁 见山 听雨 初晴 若溪 未央 清越 云深 灵犀 长歌 临风 月白")
	for i := range n {
		id, name := "wechat:h"+itoa(i), first[i%len(first)]+last[i*7%len(last)]
		k := desk.Known{ID: id, Name: name, Talk: &desk.Talk{Ring: 2, Last: time.Now().AddDate(0, 0, -i).Format(time.DateOnly)}}
		x := desk.Side{Circle: desk.Life, App: "wechat", Key: id, Name: name}
		if i < n/12+4 {
			k.Talk = &desk.Talk{Ring: 1, Days: 20 - i%12, Last: time.Now().AddDate(0, 0, -i%5).Format(time.DateOnly)}
		}
		if i%5 == 0 {
			x.Circle, x.App = desk.Work, "lark"
			x.Parts = []desk.Part{{What: "team", Text: []string{"海棠组", "银杏组", "白桦组", "云杉组"}[i/5%4], Sure: true}}
		} else if kind := kinds[i%len(kinds)]; kind != "" && i%3 > 0 {
			x.Parts = []desk.Part{{What: "relation", Text: words.For("zh-Hans").Net.Relates[kind], By: "read", Kind: kind}}
		}
		k.Sides = []desk.Side{x}
		k.Accounts = []desk.Handle{{Key: id, App: x.App, Name: name, By: "main"}}
		out = append(out, k)
	}
	return out
}

// TestManyShots draws the graph with 20, 120 and 400 people. SHOTS=dir.
func TestManyShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		for _, n := range []int{20, 120, 400} {
			for _, dark := range []bool{false, true} {
				if lang != "zh-Hans" && lang != "en" && (dark || n < 400) {
					continue
				}
				b := open(t, demo.Normal, pagePeople)
				b.d.Speak(lang)
				b.m.Speak(words.For(lang))
				b.settle()
				b.tt = ui.NewTester(b.m.Main, 1320, 860)
				b.tt.SetDark(dark)
				b.alter(func(s *desk.Snapshot) {
					x := *s.Net
					x.People, x.Asks, x.Nicks = hundreds(n), nil, nil
					if n == 120 { // still counted
						x.Counted.State = "counting"
						x.Readings = []desk.Reading{{App: desk.WeChat, On: true, State: "read", Of: "chats", Done: 36, Total: 210, Shown: n, Since: "2026-09-06"}}
					}
					s.Net = &x
				})
				b.settle()
				b.tt.Advance(time.Second)
				shoot(t, fmt.Sprintf("%s/many-%d-%s-%v.png", dir, n, lang[:2], map[bool]string{false: "light", true: "dark"}[dark]), b.tt.Image())
			}
		}
	}
}

// crowded makes up more people, to see the graph with as many as there are in
// a real one.
func crowded(n int) (out []desk.Known) {
	names := strings.Fields("安若素 岑书白 狄青禾 方砚秋 郭南星 韩知遥 姜晚舟 柯以宁 黎见山 莫听雨 倪初晴 欧阳序 潘若溪 秦未央 任清越 邵云深 陶子衿 温如故 薛灵犀 杨晚晴 叶知秋 尹长歌 俞伯安 袁朗 岳临风 詹月白 张北海 赵青梧 郑予安 朱颜")
	for i := range n {
		id := "m" + itoa(i)
		app, circle := "lark", desk.Work
		if i%5 == 4 {
			app, circle = "wechat", desk.Life
		}
		k := desk.Known{ID: id, Name: names[i%len(names)], Talk: talk([]int{1, 2, 3, 2, 3, 3, 2}[i%7]), Sides: []desk.Side{{Circle: circle, App: app, Key: id, Name: names[i%len(names)]}}, Accounts: []desk.Handle{{Key: id, App: app, Name: names[i%len(names)], By: "main"}}}
		if app == "lark" && i%8 != 7 {
			k.Sides[0].Parts = []desk.Part{{What: "team", Text: []string{"海棠组", "银杏组", "白桦组", "云杉组", "青竹组"}[i%7%5], Sure: true}}
			if i > 6 {
				k.Sides[0].Parts = append(k.Sides[0].Parts, desk.Part{What: "boss", To: "m" + itoa(i%7), Sure: i%2 == 0})
			}
		}
		if kind := kinds[i%len(kinds)]; circle == desk.Life && kind != "" {
			k.Sides[0].Parts = []desk.Part{{What: "relation", Text: words.For("zh-Hans").Net.Relates[kind], By: "read", Kind: kind}}
		}
		out = append(out, k)
	}
	return out
}
