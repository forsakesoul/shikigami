package view

import (
	"slices"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// The sentences to tap fit how things are, and each goes once it was used.
func TestIdeas(t *testing.T) {
	b := open(t, demo.Normal, pageAssist)
	w := b.m.T.Assist
	is := func(s desk.Snapshot, want ...string) {
		t.Helper()
		if got := b.m.ideas(s); !slices.Equal(got, want) {
			t.Errorf("%q, not %q", got, want)
		}
	}
	ask, covers, pause, resume := w.Ask[0], w.Ask[1], w.Ask[2], w.Ask[3]
	talk := func(parts ...desk.Outcome) *desk.Assist {
		return &desk.Assist{Entries: []desk.Spoken{{ID: "e", State: "done", Parts: parts}}}
	}
	lin := desk.Wait{ID: "w1", App: desk.Slack, Scope: desk.Person, Name: "林知夏", At: time.Now()}
	group := desk.Chat{ID: "g1", App: desk.WeChat, Scope: desk.Group, Name: "周六徒步", State: desk.Covered}
	su := desk.Chat{ID: "c1", App: desk.Slack, Scope: desk.Person, Name: "苏木", State: desk.Covered}

	is(desk.Snapshot{})                          // too old for the page
	is(desk.Snapshot{Talk: &desk.Assist{}}, ask) // nobody covered yet
	is(desk.Snapshot{Talk: &desk.Assist{}, Waiting: []desk.Wait{lin}}, ask, "接管 林知夏")
	is(desk.Snapshot{Talk: &desk.Assist{}, Chats: []desk.Chat{group}}, covers, pause) // just handed over a group
	all := desk.Snapshot{Waiting: []desk.Wait{lin}, Chats: []desk.Chat{group, su}}
	with := func(a *desk.Assist, change ...func(s *desk.Snapshot)) desk.Snapshot {
		s := all
		s.Talk = a
		for _, fn := range change {
			fn(&s)
		}
		return s
	}
	is(with(&desk.Assist{}), ask, covers, pause)
	is(with(talk(desk.Outcome{Kind: "waiting"})), covers, pause, "接管 林知夏")
	is(with(talk(desk.Outcome{Kind: "waiting"}, desk.Outcome{Kind: "covered"}, desk.Outcome{Kind: "did", Act: "pause"})), "接管 林知夏", "停止接管 苏木")
	spent := &desk.Assist{Used: []string{"waiting", "covered", "pause", "cover", "hold"}}
	is(with(spent))
	paused := func(s *desk.Snapshot) { s.Paused = true }
	is(with(spent, paused), resume) // always a way to go on
	is(with(&desk.Assist{Used: spent.Used, Entries: talk(desk.Outcome{Kind: "unclear"}).Entries}), ask, covers, pause)
	// Asked for already, kept out by the user, covered with everybody, or a name that is not plain.
	is(with(&desk.Assist{Entries: []desk.Spoken{{ID: "e", Said: ask, State: "working"}}}), covers, pause, "接管 林知夏")
	rest := &desk.Assist{Used: []string{"waiting", "covered", "pause", "hold"}}
	is(with(rest), "接管 林知夏")
	is(with(rest, func(s *desk.Snapshot) { x := lin; x.Shut = true; s.Waiting = []desk.Wait{x} }))
	is(with(rest, func(s *desk.Snapshot) { x := lin; x.App = desk.WeChat; s.Waiting, s.WeChatAll = []desk.Wait{x}, true }))
	is(with(rest, func(s *desk.Snapshot) { x := lin; x.Name = "林，别回"; s.Waiting = []desk.Wait{x} }))
	is(with(rest, func(s *desk.Snapshot) { x := lin; x.ID = "w2"; s.Waiting = []desk.Wait{lin, x} }))
}

// On the page a tap does it, and another one takes its place.
func TestIdeaTapped(t *testing.T) {
	b := open(t, demo.Normal, pageAssist)
	w := b.m.T.Assist
	first := b.m.ideas(b.m.snap.Peek())
	b.click(first[0])
	next := b.m.ideas(b.m.snap.Peek())
	if slices.Contains(next, first[0]) || b.lastSaid().Said != first[0] {
		t.Fatal(first, next)
	}
	b.tells(w.Ask[2])
	b.click(w.Ask[3])
	if b.m.snap.Peek().Paused {
		t.Error("still paused")
	}
	b.alter(func(s *desk.Snapshot) {
		s.Talk = &desk.Assist{Used: []string{"waiting", "covered", "pause", "cover", "hold"}}
	})
	b.has(w.Hello)
	for _, x := range w.Ask[:2] { // the sidebar has a button to pause
		if b.tt.Click(x) == nil {
			t.Error(x)
		}
	}
}
