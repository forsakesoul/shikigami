package demo

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// notes are what is made up about the people.
var notes = map[string]names{
	"zh-Hans": {"room": "周末徒步", "call": "知夏", "mention": "小林", "nick": "小江", "nick2": "林姐", "backend": "后端负责人", "frontend": "前端工程师", "qa": "测试", "design": "设计师", "head": "技术总监", "pm": "产品经理", "ops": "运维", "t1": "账务组", "t2": "星图组", "c1": "杭州", "c2": "成都", "o1": "3 楼", "d1": "账务 · 对账接口", "d2": "星图 · 发布", "friend": "朋友", "sis": "表妹", "met": "大学同学", "about": "一起爬山", "old": "老粉，常问种菜"},
	"en":      {"room": "Weekend hikes", "call": "Nora", "mention": "Ledger Nora", "nick": "Izzy", "nick2": "Ellis", "backend": "Backend lead", "frontend": "Frontend engineer", "qa": "Tester", "design": "Designer", "head": "Head of engineering", "pm": "Product manager", "ops": "Operations", "t1": "Ledger", "t2": "Starmap", "c1": "Bristol", "c2": "Leeds", "o1": "3rd floor", "d1": "Ledger · reconciliation API", "d2": "Starmap · releases", "friend": "Friend", "sis": "Cousin", "met": "At university", "about": "We go hiking", "old": "Long-time follower, asks about plants"},
	"ja":      {"room": "週末ハイキング", "call": "七瀬さん", "mention": "あかりちゃん", "nick": "かえちゃん", "nick2": "ななさん", "backend": "バックエンド責任者", "frontend": "フロントエンド担当", "qa": "テスト担当", "design": "デザイナー", "head": "技術部長", "pm": "プロダクト担当", "ops": "インフラ担当", "t1": "経理チーム", "t2": "スターマップ", "c1": "京都", "c2": "札幌", "o1": "3 階", "d1": "経理 · 照合 API", "d2": "スターマップ · リリース", "friend": "友だち", "sis": "いとこ", "met": "大学で", "about": "一緒に山登り", "old": "昔からのファン、野菜の質問が多い"},
	"es":      {"room": "Excursiones", "call": "Elena", "mention": "Ele", "nick": "Albi", "nick2": "Vidal", "backend": "Responsable de backend", "frontend": "Ingeniero de frontend", "qa": "Pruebas", "design": "Diseño", "head": "Directora técnica", "pm": "Producto", "ops": "Operaciones", "t1": "Contabilidad", "t2": "Starmap", "c1": "Valencia", "c2": "Bilbao", "o1": "3.ª planta", "d1": "Contabilidad · API de conciliación", "d2": "Starmap · versiones", "friend": "Amigo", "sis": "Prima", "met": "En la universidad", "about": "Vamos de excursión", "old": "Seguidor de siempre, pregunta por plantas"},
}

// net is the made-up people of the other pages, and some more.
func net(scene Scene, now time.Time, lang string) *desk.Net {
	if scene == Empty {
		return &desk.Net{}
	}
	n, w := cast[lang], notes[lang]
	said := func(what, text string) desk.Part { return desk.Part{What: what, Text: text, Sure: true, By: "said"} }
	is := func(kind, text string) desk.Part {
		return desk.Part{What: "relation", Text: text, Sure: true, By: "said", Kind: kind}
	}
	read := func(what, text string) desk.Part { return desk.Part{What: what, Text: text, By: "read"} }
	boss := func(key, name string) desk.Part {
		return desk.Part{What: "boss", Text: name, To: key, Sure: true, By: "book"}
	}
	at := func(app, key, name string, parts ...desk.Part) desk.Side {
		c := map[string]desk.Circle{"lark": desk.Work, "wechat": desk.Life}[app]
		if c == "" {
			c = desk.Fans
		}
		return desk.Side{Circle: c, App: app, Key: key, Name: name, Parts: parts}
	}
	of := func(ring, hours int, sides ...desk.Side) desk.Known {
		k := desk.Known{ID: sides[0].Key, Name: sides[0].Name, Sides: sides, Talk: &desk.Talk{Ring: ring}}
		if ring < 3 {
			k.Talk.Last, k.Talk.Days = now.Add(-time.Duration(hours)*time.Hour).Format("2006-01-02"), 20/ring/ring-hours/8
		}
		for i, x := range sides {
			by := "said"
			if i == 0 {
				by = "main"
			}
			k.Accounts = append(k.Accounts, desk.Handle{Key: x.Key, App: x.App, Name: x.Name, By: by})
		}
		return k
	}
	met := func(k desk.Known, groups int) desk.Known {
		k.Groups = groups
		return k
	}
	duty := func(k desk.Known, text string, sure bool) desk.Known {
		k.Sides[0].Duties = []desk.Duty{{ID: "f-" + k.ID, Text: text, Sure: sure}}
		return k
	}
	x := &desk.Net{Back: now.AddDate(0, -4, 0), Me: []desk.Part{said("city", w["c1"])}, People: []desk.Known{
		duty(of(1, 1, at("lark", "p1", n["c1"], said("title", w["backend"]), said("team", w["t1"]), boss("p2", n["c4"]), said("city", w["c1"]), said("near", "yes"), read("tone", "direct"),
			said("call", w["call"]), desk.Part{What: "mention", Text: w["mention"], By: "read", Also: []string{w["nick2"]}}, read("pron", "she")),
			at("wechat", "wechat:p1w", n["c1"], is("friend", w["friend"]), said("met", w["met"]), said("about", w["about"]))), w["d1"], true),
		of(1, 3, at("lark", "p2", n["c4"], said("title", w["head"]), said("city", w["c1"]), said("office", w["o1"]), said("tone", "brief"), said("pron", "he"), said("care", "ask"))),
		of(1, 5, at("lark", "p3", n["c5"], said("city", abroad[lang]), said("tone", "polite"), said("care", "show"))),
		duty(of(1, 9, at("lark", "p4", n["c9"], read("title", w["frontend"]), said("team", w["t2"]), boss("p7", n["p7"]), read("city", w["c2"]), said("near", "no"))), w["d2"], false),
		of(2, 20, at("lark", "p5", n["p5"], said("title", w["ops"]), said("team", w["t2"]), boss("p7", n["p7"]), said("city", w["c2"]))),
		of(2, 30, at("wechat", "wechat:p6", n["c6"], is("family", w["sis"]), said("city", w["c2"]), read("tone", "casual"))),
		of(2, 44, at("wechat", "wechat:o8", n["o8"], desk.Part{What: "relation", Text: w["friend"], By: "read", Kind: "friend", Why: desk.Why{Days: []string{now.AddDate(0, 0, -44).Format(time.DateOnly)}, Signs: []string{"hobby", "daily"}}})),
		of(2, 26, at("douyin", "douyin:v1", n["v1"], said("about", w["old"]))),
		met(of(3, 50, at("lark", "p7", n["p7"], said("title", w["pm"]), said("team", w["t2"]), boss("p2", n["c4"]))), 0),
		met(of(3, 60, at("lark", "o1", n["o1"], read("title", w["qa"]), read("team", w["t1"]))), 3),
		met(of(3, 70, at("lark", "o2", n["o2"], read("team", w["t1"]))), 2),
		met(of(3, 80, at("lark", "o3", n["o3"], read("title", w["design"]))), 2),
		met(of(3, 90, at("lark", "o4", n["o4"])), 1),
	}, Asks: []desk.Alike{{A: "o2", B: "wechat:o8", Name: n["o2"], Other: n["o2"]}}}
	x.People[2].Zone = "Europe/Stockholm"
	guess := func(to, name string) desk.Part { return desk.Part{What: "boss", Text: name, To: to, By: "title"} }
	for i := range x.People {
		k := &x.People[i]
		switch k.ID {
		case "p2":
			k.Lead = 3
		case "p1", "p7":
			k.Lead = 2
		case "o1", "o2":
			k.Sides[0].Parts = append(k.Sides[0].Parts, guess("p1", n["c1"]))
		}
	}
	x.Org = desk.Org{Top: "p2", Asks: []desk.Settle{{Boss: "p1", Team: w["t1"], Keys: []string{"o1", "o2"}}}, Likely: map[string][]desk.Likely{
		"me": {{To: "p2", Why: "many", N: 2}, {To: "p1", Why: "title"}, {To: "p3", Why: "lately"}},
		"p3": {{To: "p2", Why: "leads", N: 2}, {To: "p1", Why: "title"}, {To: "p7", Why: "many", N: 2}},
		"p4": {{To: "p7", Why: "team", N: 1}, {To: "p2", Why: "many", N: 2}, {To: "p1", Why: "title"}},
		"o1": {{To: "p1", Why: "rule"}, {To: "p2", Why: "many", N: 2}, {To: "p7", Why: "many", N: 2}},
		"o3": {{To: "p7", Why: "many", N: 2}, {To: "p2", Why: "many", N: 2}, {To: "p1", Why: "title"}},
	}}
	x.Counted.State, x.Counted.Often = "done", 8
	// Two who are in a WeChat group with the user.
	for i := range x.People {
		if k := &x.People[i]; k.ID == "wechat:p6" || k.ID == "wechat:o8" {
			k.Rooms, k.Drop = []desk.Room{{Chat: "wechat:1@chatroom", Name: w["room"]}}, k.ID == "wechat:o8"
			if k.Drop {
				k.Seldom, k.Sides[0].Circle, k.Talk = true, desk.Unsorted, &desk.Talk{Ring: 3}
				k.Sides[0].Parts = append(k.Sides[0].Parts, desk.Part{What: "met", Text: w["room"], Sure: true, By: "group"})
			}
		}
	}
	x.Nicks = []desk.Nick{{Text: w["nick"], Who: []string{"p7", "o1"}}}
	portraits(x)
	x.Heard = heard(now, lang)
	x.Declined = desk.Declined{List: []desk.NoMore{{ID: "two:o3 wechat:o3", Kind: "two", Name: n["o3"], Other: n["c6"]}, {ID: "gone:wechat:x", Kind: "gone", Name: n["o4"]}}, Old: 3}
	recall(x, now, lang)
	ago := func(m int) time.Time { return now.Add(-time.Duration(m) * time.Minute) }
	x.Web = desk.Web{Sessions: []desk.Worker{
		{ID: "s1", Name: n["s1"], Project: "ledger", Open: true, Busy: true, CanOpen: true, Code: "ledger-a9", Doing: n["do1"], Last: ago(1)},
		{ID: "s2", Name: n["s2"], Project: "starmap", Open: true, Busy: true, CanOpen: true, Code: "starmap-4c", Doing: n["do2"], Last: ago(3)},
		{ID: "s3", Name: n["s3"], Project: "ledger", Open: true, CanOpen: true, Code: "ledger-17", Doing: n["do3"], Since: ago(3 * 24 * 60), Last: ago(38)}, {ID: "s5", Name: n["s5"], Project: "starmap", Open: true, CanOpen: true},
	}, Matters: []desk.Matter{
		{Chat: "c2", Name: n["c2"], Group: true, Session: "s1", Kind: "follows"}, {Chat: "c1", Name: n["c1"], Session: "s1", Kind: "waits", Who: "p1"},
		{Chat: "c1", Name: n["c1"], Session: "s3", Kind: "topic", Who: "p1"}, {Chat: "c3", Name: n["c3"], Group: true, Session: "s2", Kind: "follows"},
		{Chat: "c4", Name: n["c4"], Session: "s2", Kind: "waits", Who: "p2"}, {Chat: "c9", Name: n["c9"], Session: "s2", Kind: "follows", Who: "p4"},
	}, Pass: []struct{ From, To string }{{"s5", "s2"}}}
	for i := range x.People {
		for j := range x.People[i].Sides {
			if y := &x.People[i].Sides[j]; y.App == "wechat" {
				y.Learn = &desk.Study{}
				if y.Key == "wechat:p6" {
					y.Learn = &desk.Study{On: true, Last: now.Add(-5 * time.Hour)}
				}
			}
		}
	}
	x.Readings = []desk.Reading{{App: desk.Lark, On: true, State: "done", Known: 7, Last: now.Add(-140 * time.Minute)}, {App: desk.WeChat, Named: 1, State: "off", Why: "never"}}
	x.Doubts = []desk.Doubt{{Key: "o3", Name: n["o3"], Boss: "p7", BossName: n["p7"]}}
	return x
}

// reads is the people with the reading of one app changed.
func reads(x *desk.Net, app desk.App, to func(*desk.Reading)) *desk.Net {
	y := *x
	y.Readings = slices.Clone(x.Readings)
	for i := range y.Readings {
		if r := &y.Readings[i]; r.App == app || app == "" && r.App == desk.WeChat {
			to(r)
		}
	}
	return &y
}

// settled takes the question about somebody away.
func declined(x *desk.Net, n desk.NoMore) {
	x.Declined.List = append([]desk.NoMore{n}, x.Declined.List...)
}

func settled(x *desk.Net, key string) {
	x.Doubts = slices.DeleteFunc(slices.Clone(x.Doubts), func(d desk.Doubt) bool { return d.Key == key })
}

func closed(r *desk.Reading) { r.On, r.State, r.Why, r.Next = false, "off", "closed", time.Time{} }

// unasked takes those who are settled out of the questions.
func unasked(x *desk.Net, keys []string) {
	x.Org.Orphans = slices.DeleteFunc(slices.Clone(x.Org.Orphans), func(q desk.Orphans) bool { return slices.Contains(keys, q.Keys[0]) })
	var left []desk.Settle
	for _, q := range x.Org.Asks {
		q.Keys = slices.DeleteFunc(slices.Clone(q.Keys), func(k string) bool { return slices.Contains(keys, k) })
		if len(q.Keys) > 1 {
			left = append(left, q)
		}
	}
	x.Org.Asks = left
}

func cloneNet(x *desk.Net) *desk.Net {
	if x == nil {
		return nil
	}
	c := *x
	c.People, c.Asks, c.Web.Matters = slices.Clone(x.People), slices.Clone(x.Asks), slices.Clone(x.Web.Matters)
	for i := range c.People {
		k := &c.People[i]
		k.Sides, k.Accounts = slices.Clone(k.Sides), slices.Clone(k.Accounts)
		for j := range k.Sides {
			k.Sides[j].Parts = slices.Clone(k.Sides[j].Parts)
		}
	}
	return &c
}

// marked is what the marks were, but for those of people.
type marked struct {
	all   *desk.Marks
	chats []desk.Chat
}

// Note changes the made-up people. Every change is kept, to take it back.
func (d *Service) Note(ctx context.Context, a desk.Action) (desk.Noted, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Noted{}, err
	}
	d.mu.Lock()
	was, marks := cloneNet(d.s.Net), marked{d.s.Marks, d.s.Chats}
	got, err := d.note(a)
	if err != nil {
		d.s.Net = was
	} else if a.Do != desk.NoteUndo && (len(got.Noted) > 0 || a.Do != desk.NoteSay) {
		d.n++
		got.Undo = fmt.Sprint("u", d.n)
		d.before[got.Undo] = was
		if a.Do == desk.NoteMark {
			d.marked[got.Undo] = marks
		}
	}
	d.mu.Unlock()
	if err == nil {
		d.changed()
	}
	return got, err
}

func (d *Service) note(a desk.Action) (got desk.Noted, err error) {
	x := d.s.Net
	at := func(key string) (*desk.Known, *desk.Side) {
		for i := range x.People {
			for j := range x.People[i].Sides {
				if x.People[i].Sides[j].Key == key {
					return &x.People[i], &x.People[i].Sides[j]
				}
			}
		}
		return nil, nil
	}
	set := func(side *desk.Side, p desk.Part) {
		side.Parts = slices.DeleteFunc(side.Parts, func(y desk.Part) bool { return y.What == p.What })
		if p.Text != "" {
			side.Parts = append(side.Parts, p)
		}
	}
	switch a.Do {
	case desk.NoteUndo:
		old, ok := d.before[a.ID]
		if !ok {
			return got, desk.ErrExpired
		}
		delete(d.before, a.ID)
		d.s.Net = old
		if x, ok := d.marked[a.ID]; ok {
			d.s.Marks, d.s.Chats = x.all, x.chats
			delete(d.marked, a.ID)
		}
	case desk.NoteMark:
		switch a.Tag {
		case "all":
			d.s.Marks = &desk.Marks{On: a.Text == "on"}
		case "chats":
			i := slices.IndexFunc(d.s.Chats, func(c desk.Chat) bool { return c.ID == a.ID })
			if i < 0 {
				return got, errGone
			}
			d.s.Chats = slices.Clone(d.s.Chats)
			d.s.Chats[i].Mark = a.Text
		default:
			k, _ := at(a.ID)
			if k == nil {
				return got, errGone
			}
			for i := range k.Sides {
				k.Sides[i].Mark = a.Text
			}
		}
	case desk.NoteSet:
		if done, err := remember(x, a, time.Now()); done {
			return got, err
		}
		if a.Tag == "duty" {
			for i := range x.People {
				for j := range x.People[i].Sides {
					side := &x.People[i].Sides[j]
					k := slices.IndexFunc(side.Duties, func(y desk.Duty) bool { return y.ID == a.ID })
					if k < 0 {
						continue
					}
					side.Duties = slices.Clone(side.Duties)
					if a.Text == "" {
						side.Duties = slices.Delete(side.Duties, k, k+1)
					} else {
						side.Duties[k].Text, side.Duties[k].Sure = a.Text, true
					}
					return got, nil
				}
			}
			return got, errGone
		}
		for _, key := range strings.Split(a.ID, ",") {
			_, side := at(key)
			if side == nil {
				return got, errGone
			}
			set(side, desk.Part{What: a.Tag, Text: a.Text, Sure: true, By: "said", To: a.Person})
		}
		if a.Tag == "boss" {
			unasked(x, strings.Split(a.ID, ","))
		}
	case desk.NoteSkip:
		if d := slices.IndexFunc(x.Doubts, func(d desk.Doubt) bool { return d.Key == a.ID }); d >= 0 {
			declined(x, desk.NoMore{ID: "boss:" + a.ID, Kind: "boss", Name: x.Doubts[d].Name, Other: x.Doubts[d].BossName})
		}
		settled(x, a.ID)
	case desk.NoteAgain:
		left := slices.DeleteFunc(slices.Clone(x.Declined.List), func(n desk.NoMore) bool { return n.ID == a.ID })
		if len(left) == len(x.Declined.List) {
			return got, errGone
		}
		x.Declined.List = left
	case desk.NoteSettle:
		settled(x, a.ID+a.Text)
		_, lead := at(a.Person)
		if lead == nil {
			return got, errGone
		}
		all := strings.Split(a.ID+","+a.Text, ",")
		for i, key := range all {
			if _, side := at(key); side != nil {
				p := desk.Part{What: "boss", Text: lead.Name, To: a.Person, Sure: true, By: "said"}
				if i >= len(strings.Split(a.ID, ",")) {
					p = desk.Part{What: "boss"}
				}
				set(side, p)
			}
		}
		unasked(x, all)
	case desk.NoteNick:
		if _, side := at(a.ID); side != nil {
			set(side, desk.Part{What: "mention", Text: a.Text, Sure: true, By: "said"})
		}
		x.Nicks = slices.DeleteFunc(slices.Clone(x.Nicks), func(n desk.Nick) bool { return n.Text == a.Text })
	case desk.NoteHeir:
		for i := range x.People {
			if l := x.People[i].Loose; l != nil && strings.Join(l.IDs, ",") == a.ID {
				x.People[i].Loose = nil
			}
		}
	case desk.NoteLink:
		k, _ := at(a.ID)
		if k == nil {
			return got, errGone
		}
		h := desk.Handle{Key: a.Tag + ":@" + a.Text, App: a.Tag, Name: a.Text, By: "said"}
		c := k.Sides[0].Circle
		if a.Tag == "wechat" {
			c = desk.Unsorted
		}
		side := desk.Side{Circle: c, App: a.Tag, Key: h.Key, Name: h.Name}
		if a.Person != "" {
			o, other := at(a.Person)
			if o == nil {
				return got, errGone
			}
			side, h = *other, o.Accounts[0]
			h.By = "said"
			id := o.ID
			into := k.ID
			x.People = slices.DeleteFunc(x.People, func(y desk.Known) bool { return y.ID == id })
			i := slices.IndexFunc(x.People, func(y desk.Known) bool { return y.ID == into })
			k = &x.People[i]
		}
		k.Sides, k.Accounts = append(k.Sides, side), append(k.Accounts, h)
		x.Asks = slices.DeleteFunc(x.Asks, func(y desk.Alike) bool { return y.A == a.ID && y.B == a.Person })
	case desk.NotePart:
		if i := slices.IndexFunc(x.Asks, func(y desk.Alike) bool { return y.A == a.ID && y.B == a.Person }); i >= 0 {
			declined(x, desk.NoMore{ID: "two:" + a.ID + " " + a.Person, Kind: "two", Name: x.Asks[i].Name, Other: x.Asks[i].Other})
		}
		x.Asks = slices.DeleteFunc(x.Asks, func(y desk.Alike) bool { return y.A == a.ID && y.B == a.Person })
	case desk.NoteUnlink:
		k, side := at(a.ID)
		if k == nil || len(k.Sides) < 2 {
			return got, errGone
		}
		one := *side
		k.Sides = slices.DeleteFunc(k.Sides, func(y desk.Side) bool { return y.Key == a.ID })
		k.Accounts = slices.DeleteFunc(k.Accounts, func(y desk.Handle) bool { return y.Key == a.ID })
		x.People = append(x.People, desk.Known{ID: one.Key, Name: one.Name, Sides: []desk.Side{one}, Accounts: []desk.Handle{{Key: one.Key, App: one.App, Name: one.Name, By: "main"}}})
	case desk.NoteRewrite:
		n := len(d.s.Asks)
		if d.s.Asks = slices.DeleteFunc(slices.Clone(d.s.Asks), func(y desk.Ask) bool { return y.ID == a.ID }); len(d.s.Asks) == n {
			return got, errGone
		}
	case desk.NoteHeard:
		return got, noteHeard(x, a)
	case desk.NoteHide:
		if a.Text == "off" {
			if d.whole != nil {
				x.People, d.whole = d.whole, nil
			}
			d.s.Net = reads(x, desk.App(a.Tag), func(r *desk.Reading) { *r = desk.Reading{App: r.App, State: "off", Why: "never"} })
			return got, nil
		}
		d.whole = cloneNet(x).People
		for i := range x.People {
			k := &x.People[i]
			k.Sides = slices.DeleteFunc(k.Sides, func(y desk.Side) bool { return y.App == a.Tag })
			k.Accounts = slices.DeleteFunc(k.Accounts, func(y desk.Handle) bool { return y.App == a.Tag })
		}
		x.People = slices.DeleteFunc(x.People, func(k desk.Known) bool { return len(k.Sides) == 0 })
		d.s.Net = reads(x, desk.App(a.Tag), func(r *desk.Reading) { *r = desk.Reading{App: r.App, State: "off", Why: "hidden"} })
	case desk.NoteDrop:
		if i := slices.IndexFunc(x.People, func(y desk.Known) bool { return y.ID == a.ID && y.Drop }); i >= 0 {
			declined(x, desk.NoMore{ID: "gone:" + a.ID, Kind: "gone", Name: x.People[i].Name})
		}
		x.People = slices.DeleteFunc(x.People, func(y desk.Known) bool { return y.ID == a.ID && y.Drop })
	case desk.NoteLearn:
		_, side := at(a.ID)
		if side == nil || side.Learn == nil {
			return got, errGone
		}
		side.Learn = &desk.Study{On: a.Text == "on"}
	case desk.NoteMove:
		for _, key := range strings.Split(a.ID, ",") {
			k, side := at(key)
			if side == nil {
				return got, errGone
			}
			side.Circle, k.Seldom, k.Could = desk.Circle(a.Tag), false, false
			side.Placed = side.Circle == desk.Work
		}
	case desk.NoteSay:
		// The real service reads the sentence; here it becomes a note.
		if _, nick, ok := strings.Cut(a.Text, "叫他"); ok {
			for _, k := range x.People {
				if strings.Contains(a.Text, k.Name) {
					got.Which = &desk.Which{Key: k.Sides[0].Key, Name: k.Name, Text: nick}
					return got, nil
				}
			}
		}
		for i := range x.People {
			k := &x.People[i]
			if j := slices.IndexFunc(k.Sides, func(y desk.Side) bool { return y.App != "lark" }); j >= 0 && strings.Contains(a.Text, k.Name) {
				_, _ = remember(x, desk.Action{ID: k.Sides[j].Key, Tag: "recall", Text: a.Text}, time.Now())
				got.Noted = append(got.Noted, struct{ Name, What, Text string }{k.Name, "about", a.Text})
				return got, nil
			}
		}
		got.Unclear = []string{a.Text}
	}
	return got, nil
}

func find(list []desk.Worker, id string) string {
	for _, x := range list {
		if x.ID == id {
			return x.Name + " · " + x.Project
		}
	}
	return ""
}

// abroad is the city of the one whose clock shows another time.
var abroad = map[string]string{"zh-Hans": "斯德哥尔摩", "en": "Stockholm", "ja": "ストックホルム", "es": "Estocolmo"}
