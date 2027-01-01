package view

import (
	"cmp"
	"fmt"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// madeRules is the value of madeOn for the page of the rules in force. After a
// colon stands the place, where only the rules of one chat or person show.
const madeRules = "rules"

// Where a rule holds, in the order of the page.
const (
	everywhere = iota + 1
	inChat
	ofPerson
)

// inForce is one rule. The page keeps nothing of its own: a rule is read from
// the snapshot, and changed as on the page it belongs to.
type inForce struct {
	where int
	place string // "chat:" or "person:" and the ID; empty for everywhere
	name  string
	about string // of the place

	title, sub string
	from       string // user, ai, session, default or unknown
	origin     string
	at         time.Time

	open       func() // the page it belongs to
	set        string // or the setting, see knobs
	undo, keep func() // nil: only there
	undoWord   string
	keepWord   string
}

// says is all that shows of it: with nothing of that changed, nothing is drawn
// anew.
func (r inForce) says() string {
	return fmt.Sprint(r.place, "|", r.name, "|", r.title, "|", r.sub, "|", r.from, "|", r.origin, "|", r.at.Unix(), "|", r.undo != nil, r.keep != nil)
}

// brief is a text on one line and not too long.
func brief(text string, most int) string {
	r := []rune(strings.Join(strings.Fields(text), " "))
	if len(r) > most {
		return string(r[:most]) + "…"
	}
	return string(r)
}

// fromWhom says it of one rule.
func (m *Model) fromWhom(from string) string {
	switch t := m.T; from {
	case "user", "session":
		return t.Origin.Of(desk.Origin{By: from})
	case "ai":
		return t.InForce.Learned
	case "default":
		return t.InForce.Usual
	}
	return m.T.Origin.Unknown
}

// showRules opens the page, for one place alone where that is given.
func (m *Model) showRules(place string) {
	m.tuning.Set(nil)
	if place != "" {
		place = ":" + place
	}
	m.jump(func() {
		m.leadTo(pageSettings)
		m.madeOn.Set(madeRules + place)
	})
}

// hasRules: another Mac sends all that the page needs once it allowed
// everything. A phone gets everything but what is about people.
func (m *Model) hasRules() bool { return m.host == nil || m.whole }

// inForce lists every rule: those for everything, then by chat, then by person.
func (m *Model) inForce() []inForce {
	x := m.snap.Get()
	out := m.generalRules(x)
	for _, c := range x.Chats {
		out = append(out, m.chatRules(c)...)
	}
	if x.Net != nil && !onPhone {
		w := &webbing{Model: m}
		for _, k := range x.Net.People {
			out = append(out, w.personRules(k, x)...)
		}
	}
	if onPhone {
		out = slices.DeleteFunc(out, func(r inForce) bool { return r.where == ofPerson })
	}
	slices.SortStableFunc(out, func(a, b inForce) int { return cmp.Compare(a.where, b.where) })
	return out
}

// rulesHere are those of one place that somebody set or that were learned.
func (m *Model) rulesHere(place string) (n int) {
	for _, r := range m.inForce() {
		if r.place == place && r.from != "default" {
			n++
		}
	}
	return n
}

func (m *Model) generalRules(x desk.Snapshot) (out []inForce) {
	t, w := m.T, m.T.InForce
	people := func() {
		m.jump(func() { m.peopleTab.Set(4); m.leadTo(pagePeople) })
	}
	if onPhone { // it has neither these settings nor the page of people
		people = nil
	}
	do := func(a desk.Action) func() { return func() { m.Do(a) } }
	add := func(r inForce) {
		r.where = cmp.Or(r.where, everywhere)
		if r.name == "" {
			r.name = w.Scopes[everywhere]
		}
		if r.open == nil {
			if id := r.set; id != "" && !onPhone { // it has none of these settings
				r.open = func() { m.toSetting(id) }
			}
		}
		if r.from == "" {
			r.from = "user"
		}
		r.origin = cmp.Or(r.origin, m.fromWhom(r.from))
		r.undoWord = cmp.Or(r.undoWord, t.Origin.Back)
		out = append(out, r)
	}
	if x.All {
		add(inForce{title: t.AllLark, sub: t.AllLarkSub, open: func() { m.Go(pageHome) }, undo: do(desk.Action{Do: desk.UncoverAll, App: desk.Lark})})
	}
	if x.WeChatAll {
		add(inForce{title: t.AllWeChat, sub: t.AllWeChatSub, open: func() { m.Go(pageHome) }, undo: do(desk.Action{Do: desk.UncoverAll, App: desk.WeChat})})
	}
	if x.Trial {
		add(inForce{title: t.TrialMode, sub: t.TrialModeSub, open: func() { m.Go(pageHome) }, undo: do(desk.Action{Do: desk.GoLive})})
	}
	if x.Free != nil && x.Free.On {
		add(inForce{title: t.FreeHand, sub: t.FreeSub, set: "free", undo: do(desk.Action{Do: desk.Unfree, App: desk.Lark})})
	}
	if x.TrustAll {
		add(inForce{title: t.TrustAll, sub: t.TrustAllSub, set: "all", undo: do(desk.Action{Do: desk.DistrustAll, App: desk.Lark})})
	}
	if x.Usual != nil && strings.TrimSpace(*x.Usual) != "" {
		add(inForce{title: brief(*x.Usual, 90), sub: t.Tune.Speak.Usual, from: "unknown", set: "voice"})
	}
	if x.Marks != nil {
		r := inForce{title: t.Net.MarkOff, sub: t.Net.MarkTitle, from: "default", set: setMarks}
		if x.Marks.On {
			r.title, r.from = t.Net.MarkOn, "user"
			r.undo = func() { m.note(desk.Action{Do: desk.NoteMark, Tag: "all", Text: "off"}) }
		}
		add(r)
	}
	if n := x.Notify; n != nil && n.From != n.To {
		r := inForce{title: w.Hours(n.From, n.To), sub: w.Quiet, set: "quiet"}
		if n.From == 23 && n.To == 8 {
			r.from = "default"
		}
		add(r)
	}
	for _, r := range x.Rules {
		from := "default"
		if r.Set {
			from = "user"
		}
		add(inForce{title: t.Rules[r.Rule], sub: dotted(w.Tag(r.Tag), t.RuleCount(r.People)), from: from, open: people})
	}
	for _, d := range x.Delegates {
		r := inForce{title: w.Decides(deciders(d)), sub: dotted(m.scopeOf(d), m.saidBy(desk.Delegate{By: d.By})), at: d.At, set: setDelegates, undoWord: t.EndIt, undo: do(desk.Action{Do: desk.Unappoint, ID: d.ID, Name: deciders(d)})}
		if id := strings.TrimPrefix(d.ID, "group:"); d.Scope == "group" {
			if c := find(x.Chats, func(c desk.Chat) bool { return c.ID == id }); c.ID != "" {
				r.where, r.place, r.name, r.about = inChat, "chat:"+c.ID, c.Name, t.Kind(c.App, c.Scope)
			}
		}
		add(r)
	}
	for _, a := range x.Allowed {
		title, about := m.allows(a)
		add(inForce{title: title, sub: dotted(about, m.allowedFor(a)), at: a.At, set: setAllowed, undoWord: t.Allowed.End, undo: do(desk.Action{Do: desk.Disallow, ID: a.ID, Tag: a.Kind})})
	}
	for _, p := range x.Plugins {
		if p.Ready {
			add(inForce{title: p.Name, sub: dotted(t.Allowed.Plugins, t.Allowed.PluginsSub), at: p.Added, set: "plugins", undoWord: t.Allowed.Drop, undo: do(desk.Action{Do: desk.DropPlugin, ID: p.Name, Name: p.Name})})
		}
	}
	// Whom the user trusts stands with the chat or the person.
	trusted := func(p desk.Trusted, r inForce) {
		r.name, r.about = p.Name, m.appName(p.App)
		if p.Group {
			r.where, r.place = inChat, "chat:"+p.ID
			if c := find(x.Chats, func(c desk.Chat) bool { return c.ID == p.ID }); c.ID != "" {
				r.about = t.Kind(c.App, c.Scope)
			}
		} else {
			r.where, r.place = ofPerson, "person:"+m.whose(x, keyOf(desk.Contact{ID: p.ID, App: p.App}))
		}
		add(r)
	}
	for _, p := range x.Trusts {
		if p.Group && slices.ContainsFunc(x.Chats, func(c desk.Chat) bool { return c.ID == p.ID && c.Follow != nil && c.Follow.Trusted }) {
			continue // it says who set it there
		}
		trusted(p, inForce{title: w.Trusts, sub: t.TrustSection, set: setTrusted, undo: do(desk.Action{Do: desk.Distrust, ID: p.ID, App: p.App, Name: p.Name})})
	}
	for _, p := range x.Except {
		trusted(p, inForce{title: w.NoTrust, sub: t.TrustSection, set: setExcept, undo: do(desk.Action{Do: desk.Include, ID: p.ID, App: p.App, Name: p.Name})})
	}
	return out
}

// whose is the ID of the card with an account, or the account itself.
func (m *Model) whose(x desk.Snapshot, key string) string {
	if x.Net != nil {
		if k := find(x.Net.People, func(k desk.Known) bool { return k.Side(key).Key != "" }); k.ID != "" {
			return k.ID
		}
	}
	return key
}

func (m *Model) chatRules(c desk.Chat) (out []inForce) {
	t, w, who := m.T, m.T.InForce, 0
	if c.Scope == desk.Group {
		who = 1
	}
	open := func() { m.Go(pageChats) }
	if m.tunes(c) {
		open = func() { m.tuning.Set(&c) }
	}
	add := func(r inForce) {
		r.where, r.place, r.name, r.about, r.open = inChat, "chat:"+c.ID, c.Name, t.Kind(c.App, c.Scope), open
		r.origin, r.undoWord = cmp.Or(r.origin, m.fromWhom(r.from)), cmp.Or(r.undoWord, t.Origin.Back)
		out = append(out, r)
	}
	do := func(a desk.Action) func() {
		a.ID, a.App = c.ID, c.App
		return func() { m.Do(a) }
	}
	// One whose origin is noted. What a session set goes back by itself, and can
	// be kept; what the user set goes back as on the panel.
	noted := func(rule string, r inForce, undo func()) {
		o := c.Origins[rule]
		r.from, r.origin, r.at, r.undo = cmp.Or(o.By, "unknown"), brief(t.Origin.Of(o), 34), o.At, undo
		if o.By == "session" {
			r.undo, r.keep, r.keepWord = m.settle(desk.RuleBack, c.App, c.ID, rule), m.settle(desk.RuleKeep, c.App, c.ID, rule), t.Origin.Keep
		}
		add(r)
	}
	if c.State == desk.Held {
		add(inForce{title: t.KeepOut, from: "user", undo: do(desk.Action{Do: desk.Admit, Name: c.Name})})
	}
	if l := c.Manner(); l != "" && l != desk.Normal && len(c.Levels) > 0 {
		r := inForce{title: t.Tune.Careful, sub: t.Tune.CarefulSub, from: "user"}
		most := 0
		if c.Limit != nil {
			most = c.Limit.Most
		}
		switch l {
		case desk.Casual:
			r.title, r.sub = t.Tune.Casual, t.Tune.CasualSub(most)
		case desk.Sparing:
			r.title, r.sub = t.Tune.Sparing, t.Tune.SparingSub(most)
		}
		if slices.Contains(c.Levels, desk.Normal) {
			r.undo = do(desk.Action{Do: desk.ChatLevel, Text: string(desk.Normal), Name: c.Name})
		}
		add(r)
	}
	// With the mark an AI does not write as the user.
	if own := ownVoice(c); strings.TrimSpace(own) != "" && !c.Marked {
		r := inForce{title: brief(own, 90), sub: w.Speaks, from: "user", at: c.Voice.At, undo: do(desk.Action{Do: desk.SetVoice, Name: c.Name})}
		if c.Voice.Learnt > 0 {
			r.from, r.origin = "ai", w.Learnt(c.Voice.Learnt)
		}
		add(r)
	}
	wants := func(text string, undo func()) {
		if strings.TrimSpace(text) == "" {
			return
		}
		about := t.Origin.Theirs[who]
		if c.Origins["wish"].By == "user" {
			about = t.Tune.Speak.Wants[who]
		}
		noted("wish", inForce{title: brief(text, 90), sub: about}, undo)
	}
	if c.Follow != nil && c.Follow.Wish != "" {
		wants(c.Follow.Wish, nil)
	} else if c.Wish != nil {
		wants(*c.Wish, do(desk.Action{Do: desk.SetWish, Name: c.Name}))
	}
	if c.Mark != "" {
		title := t.Net.MarkOn
		if c.Mark == "off" {
			title = t.Net.MarkOff
		}
		noted("mark", inForce{title: title, sub: t.Net.MarkTitle}, do(desk.Action{Do: desk.NoteMark, Tag: "chats"}))
	}
	if _, set := c.Origins["limit"]; set && c.Limit != nil {
		noted("limit", inForce{title: w.Hour(c.Limit.Most)}, do(desk.Action{Do: desk.ChatLimit, Name: c.Name}))
	}
	if f := c.Follow; f != nil {
		if f.Wakes == "all" || len(f.Words) > 0 || f.Bots != "" || f.Keep {
			about := t.Allowed.Wakes
			if f.Keep {
				about = dotted(about, t.Allowed.Keep)
			}
			add(inForce{title: m.wakes(*f, who), sub: about, from: "unknown"})
		}
		for _, x := range []struct {
			rule, title string
			on          bool
		}{{"acks", t.Allowed.Acks, f.Acks}, {"results", t.Allowed.Results(f.Results), f.Results > 0}, {"trust", dotted(t.Allowed.Trusted, t.Allowed.TrustedSub), f.Trusted}} {
			if x.on {
				noted(x.rule, inForce{title: x.title, sub: t.Allowed.Follow[who]}, m.settle(desk.RulePlain, c.App, c.ID, x.rule))
			}
		}
	}
	return out
}

// personRules are the parts of a card that decide how somebody is written to.
// What they do and where they are is on the card alone.
func (w *webbing) personRules(k desk.Known, x desk.Snapshot) (out []inForce) {
	t, f := w.T, w.T.InForce
	open := func() {
		w.jump(func() {
			w.openCard = k.ID
			w.peopleTab.Set(0)
			w.leadTo(pagePeople)
		})
	}
	set := func(id, what, text, to string) func() {
		return func() { w.note(desk.Action{Do: desk.NoteSet, ID: id, Tag: what, Text: text, Person: to}) }
	}
	for _, y := range k.Sides {
		app := ""
		if len(k.Sides) > 1 {
			app = t.Net.Apps[y.App]
		}
		add := func(r inForce) {
			r.where, r.place, r.name, r.open = ofPerson, "person:"+k.ID, k.Name, open
			r.sub = dotted(r.sub, app)
			r.origin, r.undoWord = cmp.Or(r.origin, w.fromWhom(r.from)), cmp.Or(r.undoWord, t.Origin.Back)
			if r.keep != nil {
				r.undoWord, r.keepWord = f.Wrong, f.Right
			}
			out = append(out, r)
		}
		for _, p := range y.Parts {
			if !slices.Contains([]string{"tone", "care", "call", "mention", "pron"}, p.What) || p.Text == "" || p.By == "once" {
				continue
			}
			title := cmp.Or(w.names(p.What)[p.Text], p.Text)
			if p.Text == "-" {
				title = t.Net.NoNick
			}
			r := inForce{title: title, sub: w.partName(p.What), from: "ai", undo: set(y.Key, p.What, "", "")}
			switch {
			case p.Sure && p.By == "said":
				r.from = "user"
			case !p.Sure:
				r.keep = set(y.Key, p.What, p.Text, p.To)
				fallthrough
			default:
				r.sub = dotted(r.sub, w.from(p.What, p))
			}
			add(r)
		}
		for _, h := range k.Own {
			if h.What != "habit" || h.App != y.App || h.Old {
				continue
			}
			r := inForce{title: h.Text, sub: t.Recall.Whats[h.What], from: "ai", at: h.At, undo: set(h.ID, "own", "", "")}
			if h.By == "said" {
				r.from = "user"
			} else {
				r.sub = dotted(r.sub, w.where(h.App, h.Where, h.Group, h.At))
				r.at = time.Time{} // it is said there
			}
			if !h.Sure {
				r.keep = set(h.ID, "own", h.Text, "")
			}
			add(r)
		}
		if y.Mark != "" {
			title := t.Net.MarkOn
			if y.Mark == "off" {
				title = t.Net.MarkOff
			}
			add(inForce{title: title, sub: t.Net.MarkTitle, from: "user", undo: func() { w.note(desk.Action{Do: desk.NoteMark, Tag: "people", ID: y.Key}) }})
		}
		for _, g := range y.Tags {
			rule := find(x.Rules, func(r desk.TagRule) bool { return strings.EqualFold(r.Tag, g.Text) }).Rule
			if rule == "" || rule == desk.RuleOff {
				continue // it changes nothing
			}
			r := inForce{title: t.Rules[rule], sub: f.Tag(g.Text), from: "user", undo: func() { w.Do(desk.Action{Do: desk.Wrong, ID: g.ID, Tag: g.Text}) }}
			if !g.Sure {
				r.from = "ai"
				r.keep = func() { w.Do(desk.Action{Do: desk.Right, ID: g.ID, Tag: g.Text}) }
			}
			add(r)
		}
	}
	return out
}

var fromInk = map[string]tone{"user": toneAccent, "ai": toneWait, "session": toneGood, "default": toneQuiet, "unknown": toneQuiet}

// placesAtOnce are the chats and people that show at first: there can be
// hundreds.
const placesAtOnce = 40

// rulesPage lists all rules in force, or those of one place.
func (m *Model) rulesPage(place string) {
	t := m.T.InForce
	m.under(t.Title, func() { m.goUp(setRules) })
	query, scope, most := ui.NewSignal(""), ui.NewSignal(0), ui.NewSignal(placesAtOnce)
	hidden := ui.NewSignal("default")
	all := ui.NewMemoFunc(func() []inForce {
		return slices.DeleteFunc(m.inForce(), func(r inForce) bool { return place != "" && r.place != place })
	}, nil)
	// near is what the search and the scope leave, before the origins.
	near := func() []inForce {
		q, at := strings.TrimSpace(query.Get()), scope.Get()
		return slices.DeleteFunc(slices.Clone(all.Get()), func(r inForce) bool {
			return at != 0 && r.where != at || q != "" && !matches(strings.Join([]string{r.title, r.sub, r.name, r.origin}, " "), q)
		})
	}
	off := func(from string) bool { return slices.Contains(strings.Split(hidden.Get(), ","), from) }
	shown := func() []inForce { return slices.DeleteFunc(near(), func(r inForce) bool { return off(r.from) }) }
	m.sheet(func() {
		if place == "" {
			ui.SearchField(query).Placeholder(t.Find).Label(t.Find).Style(s.Height(34))
		} else {
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				ui.Text(func() string {
					for _, r := range all.Get() {
						return r.name
					}
					return ""
				}).Style(heading, s.Grow(1), s.MinWidth(0), oneLine)
				button(t.Whole, nil, bare, func() { m.jump(func() { m.madeOn.Set(madeRules) }) })
			})
		}
		ui.Row().Style(s.Gap(8), s.Wrap(true), s.Align(s.Center)).Children(func() {
			if place == "" {
				ui.Segmented(scope, t.Scopes[:]...).Label(t.Title)
			}
			for _, from := range []string{"user", "ai", "session", "unknown", "default"} {
				count := func() (n int) {
					for _, r := range near() {
						if r.from == from {
							n++
						}
					}
					return n
				}
				ui.DynamicOn(func() string { return fmt.Sprint(count(), off(from)) }, func(string) {
					n, hide := ui.Untrack(count), ui.Untrack(func() bool { return off(from) })
					if n == 0 {
						return
					}
					ink, label := fromInk[from], dotted(t.From[from], itoa(n))
					if hide {
						ink, label = toneQuiet, dotted(label, t.Off)
					}
					ui.ButtonBase().Label(label).OnClick(func() {
						list := strings.Split(hidden.Peek(), ",")
						if hide {
							list = slices.DeleteFunc(list, func(x string) bool { return x == from })
						} else {
							list = append(list, from)
						}
						hidden.Set(strings.Join(list, ","))
					}).Style(s.Height(26), s.Padding(0, 10), s.Radius(13), s.Background(ink.tint), s.NoShrink(true), s.Hover(s.Background(quietOver))).Children(func() {
						ui.Text(label).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(ink.ink), s.NoWrap(true))
					})
				})
			}
		})
		ui.DynamicOn(func() string {
			var out strings.Builder
			for _, r := range shown() {
				out.WriteString(r.says() + "\n")
			}
			return out.String() + itoa(most.Get())
		}, func(string) { m.ruleGroups(ui.Untrack(shown), place != "", most) })
		if onPhone && place == "" {
			ui.Text(t.OnMac).Style(small, s.Padding(4, 4))
		}
	})
}

// ruleGroups are the rules under the names of their places.
func (m *Model) ruleGroups(list []inForce, alone bool, most *ui.Signal[int]) {
	if len(list) == 0 {
		ui.Text(m.T.InForce.None).Style(small, s.Padding(12, 16))
		return
	}
	by := map[string][]inForce{}
	var order []string
	for _, r := range list {
		if by[r.place] == nil {
			order = append(order, r.place)
		}
		by[r.place] = append(by[r.place], r)
	}
	for _, at := range order[:min(len(order), most.Peek())] {
		rules := by[at]
		first := rules[0]
		ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			if !alone {
				ui.Row().Style(s.Padding(0, 4), s.Gap(8), s.Align(s.Center)).Children(func() {
					caption(dotted(first.name, first.about)).Style(s.Grow(1), s.MinWidth(0), oneLine)
				})
			}
			ui.Column().Style(card).Children(func() {
				for i, r := range rules {
					if i > 0 {
						line()
					}
					m.ruleRow(r)
				}
			})
		})
	}
	if left := len(order) - most.Peek(); left > 0 {
		button(m.T.InForce.More(left), nil, plain, func() { most.Update(func(n int) int { return n + 200 }) }).Style(s.AlignSelf(s.Center))
	}
}

func (m *Model) ruleRow(r inForce) {
	text := func() {
		ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(r.title).Style(strong)
			if r.sub != "" {
				ui.Text(r.sub).Style(small)
			}
		})
	}
	chevron := func() {
		if r.open != nil {
			ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.TextColor(s.Palette.TextMuted), s.NoShrink(true))
		}
	}
	about := func() {
		origin := r.origin
		if !r.at.IsZero() {
			origin = dotted(origin, m.T.Dates.Day(r.at.Local()))
		}
		pill(origin, fromInk[r.from])
		if onPhone {
			ui.Column().Style(s.Grow(1))
		}
		if r.keep != nil {
			button(r.keepWord, nil, bare, r.keep).Label(r.keepWord + " " + r.title).Disabled(m.locked)
		}
		if r.undo != nil {
			button(r.undoWord, nil, plain, r.undo).Label(r.undoWord + " " + r.title).Disabled(m.locked)
		}
	}
	if onPhone { // the text needs the whole width
		ui.Column().Style(s.Padding(11, 16), s.Gap(8)).Children(func() {
			if r.open == nil {
				ui.Row().Children(text)
			} else {
				ui.ButtonBase().Label(r.name+" "+r.title).OnClick(r.open).Style(s.Width(s.Fill), s.Gap(8), s.Align(s.Center), s.Justify(s.Start)).Children(func() {
					text()
					chevron()
				})
			}
			ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Wrap(true)).Children(about)
		})
		return
	}
	ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Padding(0, 12, 0, 0)).Children(func() {
		ui.ButtonBase().Label(r.name+" "+r.title).OnClick(r.open).Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Justify(s.Start), s.Padding(11, 4, 11, 16), s.Hover(s.Background(s.Palette.SurfaceHover))).Children(text)
		about()
		chevron()
	})
}

// allRules leads from a chat or a person to all the rules that hold there.
func (m *Model) allRules(place string) {
	if !m.hasRules() {
		return
	}
	n := ui.NewMemoFunc(func() int { return m.rulesHere(place) }, func(a, b int) bool { return a == b })
	ui.DynamicOn(n.Get, func(n int) {
		if n > 0 {
			ui.Row().Style(s.Margin(0, 0, 0, -8)).Children(func() {
				button(m.T.InForce.Here(n), icons.ChevronRight, bare, func() { m.showRules(place) })
			})
		}
	})
}
