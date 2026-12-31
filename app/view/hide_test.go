package view

import (
	"slices"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// tall has room for all of a card.
func tall(t *testing.T) *bench {
	b := open(t, demo.Normal, pagePeople)
	b.tt = ui.NewTester(b.m.Main, 1320, 3400)
	b.settle()
	return b
}

// newcomers are people known from a chat app, in no circle yet.
func (b *bench) newcomers(n int) {
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.People = slices.Clone(x.People)
		for i := range n {
			key := "wechat:n" + itoa(i)
			x.People = append(x.People, desk.Known{ID: key, Name: "新朋" + itoa(i), Talk: talk(2), Sides: []desk.Side{{Circle: desk.Unsorted, App: "wechat", Key: key, Name: "新朋" + itoa(i)}}, Accounts: []desk.Handle{{Key: key, App: "wechat", Name: "新朋" + itoa(i), By: "main"}}})
		}
		s.Net = &x
	})
}

// From a card a whole app is left out, and taken back. Who has another account
// stays.
func TestHideAppOnCard(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.click("林知夏")
	b.click(w.Recall.Rest)
	b.click(w.Hide.App(w.Net.Apps["wechat"]))
	b.has(w.Hide.Gone(w.Net.Apps["wechat"]))
	if len(b.known("p1").Sides) != 1 || b.known("wechat:p6").ID != "" || !b.m.hides(desk.WeChat) {
		t.Fatalf("%+v", b.known("p1"))
	}
	b.click(w.Undo)
	if len(b.known("p1").Sides) != 2 || b.known("wechat:p6").ID == "" || b.m.hides(desk.WeChat) {
		t.Error("not taken back")
	}
}

// Where the apps are connected one is left out, and shown again with a click.
// Where they are read there is only the way there.
func TestHideAppWhereItIsConnected(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.m.Go(pageSettings)
	b.settle()
	b.click(w.Hide.App(w.Net.Apps["wechat"]))
	b.has(w.Hide.Why)
	if b.known("wechat:p6").ID != "" {
		t.Error("still there")
	}
	b.m.Go(pagePeople)
	b.settle()
	b.click(w.Net.Sources)
	b.click(w.Fit.Hidden)
	b.click(w.Hide.Show + " " + w.Net.Apps["wechat"])
	if b.known("wechat:p6").ID == "" || b.tt.HasText(w.Hide.Why) {
		t.Error("does not come back")
	}
}

// Who only said a few words in a group is counted below the graph, and found
// in the list.
func TestHardlyKnown(t *testing.T) {
	b := tall(t)
	w := b.m.T
	if b.tt.HasExactText("阿澈") {
		t.Error("in the graph")
	}
	b.click(w.Net.More(1))
	b.has("阿澈", w.Hide.Seldom, w.Hide.Unsorted)
}

// Private life has only those who belong there. The others are one click away,
// and several are sorted at once.
func TestSortSeveral(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.newcomers(3)
	b.has("新朋0", w.Hide.Beside)
	b.click(w.Net.Life)
	if b.tt.HasExactText("新朋0") {
		t.Error("nobody said that they are private life")
	}
	b.click(w.Hide.UnsortedN(4))
	b.has("新朋0", "阿澈")
	b.click(w.Hide.PickAll + " " + (&webbing{Model: b.m}).ringName(2, b.m.web()))
	b.has(w.Net.Chosen(3), w.Hide.Sort)

	b = tall(t)
	b.click(w.Net.List)
	b.click(w.Hide.PickAll + " " + w.Hide.Seldom)
	b.click(w.Net.SetFor + " 小满")
	b.has(w.Net.Chosen(2))
	b.click(w.Net.NotSet)
	b.tt.Key(0, ui.KeyDown) // the word is on the page twice, so not with a click
	b.tt.Key(0, ui.KeyEnter)
	b.settle()
	b.click(w.Net.Apply)
	if x := b.known("wechat:o8"); !x.In(desk.Life) || x.Seldom || !b.known("wechat:p6").In(desk.Life) {
		t.Errorf("%+v", x)
	}
	b.click(w.Undo)
	if !b.known("wechat:o8").In(desk.Unsorted) {
		t.Error("not taken back")
	}
}

// A private life with nobody in it says so, and leads to who is not sorted.
func TestNobodyInPrivateLife(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.alter(func(s *desk.Snapshot) { s.Net = &desk.Net{Readings: s.Net.Readings, Counted: s.Net.Counted} })
	b.newcomers(2)
	b.click(w.Net.Life)
	b.has(w.Hide.NoLife)
	b.click(w.Hide.UnsortedN(2))
	b.has("新朋0", "新朋1")
}

// An empty private life offers to put in those the user has talked with, in one
// step, and nobody else.
func TestPutIn(t *testing.T) {
	b := tall(t)
	w := b.m.T
	var keys []string
	for _, k := range b.m.web().People {
		for _, x := range k.Sides {
			if x.Circle == desk.Life && x.App != "lark" {
				keys = append(keys, x.Key)
			}
		}
	}
	b.m.note(desk.Action{Do: desk.NoteMove, ID: strings.Join(keys, ","), Tag: string(desk.Unsorted)})
	b.settle()
	b.click(w.Net.Life)
	b.has(w.Hide.NoLife)
	if b.tt.HasExactText(w.Hide.PutIn(0)) {
		t.Error("a step for nobody")
	}
	could := map[string]bool{}
	b.alter(func(s *desk.Snapshot) {
		n := *s.Net
		n.People = slices.Clone(n.People)
		for i, k := range n.People {
			if len(could) < 2 && slices.ContainsFunc(k.Sides, func(x desk.Side) bool { return slices.Contains(keys, x.Key) }) {
				n.People[i].Could, could[k.ID] = true, true
			}
		}
		s.Net = &n
	})
	b.click(w.Hide.PutIn(2))
	for _, k := range b.m.web().People {
		if k.In(desk.Life) != could[k.ID] {
			t.Error(k.ID, k.In(desk.Life))
		}
	}
	b.click(w.Undo)
	b.has(w.Hide.NoLife)
}

// What is not known of somebody is one line, until it is opened.
func TestFill(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.click("林知夏")
	b.has(w.Net.Parts["title"])
	if b.tt.HasExactText(w.Net.Parts["care"]) {
		t.Error("an empty line shows")
	}
	b.click(w.Recall.Rest)
	b.click(w.Hide.Fill)
	b.has(w.Net.Parts["care"])
}
