package view

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
)

func (b *bench) lacks(text string) {
	b.Helper()
	if b.tt.HasExactText(text) {
		b.Errorf("%q shows", text)
	}
}

// snapshot is a picture to look at, when SHOTS names a folder.
func (b *bench) snapshot(t *testing.T, name string) {
	if dir := os.Getenv("SHOTS"); dir != "" {
		shoot(t, filepath.Join(dir, name+".png"), b.tt.Image())
	}
}

// inGroup puts those with the keys in a group of Lark, and somebody more who is
// hardly known.
func (b *bench) inGroup(chat, name string, ids ...string) {
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.People = slices.Clone(x.People)
		r := desk.Room{Chat: chat, Name: name}
		for i := range x.People {
			if k := &x.People[i]; slices.Contains(ids, k.ID) {
				k.Rooms = append(slices.Clone(k.Rooms), r)
			}
		}
		x.People = append(x.People, desk.Known{ID: "ou_quiet", Name: "静编造", Seldom: true, Talk: talk(3), Rooms: []desk.Room{r}, Sides: []desk.Side{{Circle: desk.Work, App: "lark", Key: "ou_quiet", Name: "静编造"}}, Accounts: []desk.Handle{{Key: "ou_quiet", App: "lark", Name: "静编造", By: "main"}}})
		s.Net = &x
	})
}

// One group is picked for the graph and the list, by the menu or by its name on
// a line. Those who are hardly known show then too.
func TestByRoom(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.inGroup("oc_x", "编造项目群", "p1", "p3")
	p1, p3, other := b.known("p1").Name, b.known("p3").Name, b.known("p4").Name
	b.has(other)
	if b.tt.HasExactText("静编造") {
		t.Error("in the graph though hardly known")
	}
	b.click(p1)
	b.click("编造项目群")
	b.has("静编造", p1, p3, "编造项目群 · 3")
	b.lacks(other)
	b.click(w.Net.List)
	b.has("静编造", p1, p3)
	b.lacks(other)
	b.snapshot(t, "room-list")
	b.click(w.Net.Graph)
	b.snapshot(t, "room-graph")
}

// What is looked for is laid out anew: also those who are hardly known, and a
// group by its name.
func TestSearchInGraph(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.inGroup("oc_x", "编造项目群", "p1", "p3")
	p1, p2 := b.known("p1").Name, b.known("p2").Name
	b.click(w.Net.Search)
	b.tt.Type("编造项目")
	b.settle()
	b.has("静编造", p1)
	b.lacks(p2)
	b.snapshot(t, "room-search")
}

// Who is not sorted has a place of their own, as long as there is anybody.
func TestUnsortedTab(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.newcomers(2)
	b.click(w.Hide.Unsorted)
	b.has("新朋0", "新朋1")
	b.lacks(b.known("p2").Name)
	b.snapshot(t, "room-unsorted")
	// The service knows only one of them, so this leaves nobody unsorted.
	b.m.note(desk.Action{Do: desk.NoteMove, ID: "wechat:o8", Tag: string(desk.Work)})
	b.settle()
	if x := b.known("wechat:o8").Sides[0]; x.Circle != desk.Work || !x.Placed {
		t.Errorf("%+v", x)
	}
	b.lacks(w.Hide.Unsorted)
	b.has(b.known("p2").Name)
}

// Somebody of a private app is put with work from their card, which says that
// this is only for the page.
func TestToWorkOnCard(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.click(w.Net.List)
	b.click("阿澈")
	b.lacks(w.Hide.PlacedWhy)
	b.click(w.Hide.ToWork)
	b.has(w.Hide.PlacedWhy, w.Hide.NotWork)
	b.snapshot(t, "room-card")
	b.click(w.Hide.NotWork)
	b.lacks(w.Hide.PlacedWhy)
}

// Of those who are not sent, each circle counts its own.
func TestHiddenByCircle(t *testing.T) {
	b := tall(t)
	w := b.m.T
	b.alter(func(s *desk.Snapshot) {
		x := *s.Net
		x.Hidden, x.HiddenIn = 9, map[desk.Circle]int{desk.Work: 7, desk.Life: 2}
		for i := range x.People {
			x.People[i].Seldom = false
		}
		s.Net = &x
	})
	b.has(w.Net.More(9))
	b.click(w.Net.Life)
	b.has(w.Net.More(2))
	b.lacks(w.Net.More(9))
}
