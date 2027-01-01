package view

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// folksOf opens the page as a real phone has it: the snapshot has no people.
func folksOf(t *testing.T, tag string) *bench {
	b := phone(t, demo.Normal, pageChats, tag, Remote{})
	x := b.m.snap.Peek()
	x.Net = nil
	b.m.snap.Set(x)
	b.settle()
	b.click(b.m.T.Folks.Title)
	b.tt.Advance(time.Second)
	b.settle()
	return b
}

func TestPhonePeople(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := folksOf(t, tag)
			got, err := b.d.Folks(t.Context(), desk.FolksAsk{})
			if err != nil || len(got.People) == 0 {
				t.Fatal(got, err)
			}
			all, _ := b.d.Load(t.Context())
			for _, k := range all.Net.People { // the one of whom most is held back
				if len(k.Moments) > 0 && len(k.Contacts) > 0 {
					b.click(k.Name)
					b.tt.Advance(2 * time.Second)
					b.settle()
					shown := strings.Join(b.tt.Texts(), "\n")
					for _, value := range []string{k.Gist.Text, k.Contacts[0].Text} {
						if value != "" && !strings.Contains(shown, value) {
							t.Errorf("missing card field %q", value)
						}
					}
					card, err := b.d.Card(t.Context(), k.ID)
					if err != nil {
						t.Fatal(err)
					}
					for _, n := range card.Person.Own {
						if n.What == "company" || len(n.Quote) > 0 {
							t.Fatal("private source on phone")
						}
						if n.What == "birthday" && !strings.Contains(shown, b.m.sayOf(n)) {
							t.Error("birthday missing")
						}
					}
					for _, n := range card.Person.Contacts {
						if len(n.Quote) > 0 || n.Where != "" {
							t.Fatal("contact source on phone")
						}
					}
					count := 0
					for _, n := range card.Person.Moments {
						if n.Text != "" && n.Text != card.Person.Gist.Text {
							count++
						}
					}
					if count > momentsShown {
						b.click(b.m.T.Recall.More(count - momentsShown))
						shown = strings.Join(b.tt.Texts(), "\n")
					}
					for _, n := range card.Person.Moments {
						if !strings.Contains(shown, n.Text) {
							t.Error("missing impression")
						}
						if len(n.Quote) > 0 || n.Where != "" {
							t.Fatal("impression source on phone")
						}
					}
					if u := b.tt.Untracked(); len(u) > 0 {
						t.Errorf("read once and never again: %v", u)
					}
					if tag != "zh-Hans" {
						if f := b.foreign(tag); len(f) > 0 {
							t.Errorf("in Chinese: %q", f)
						}
					}
					return
				}
			}
			t.Fatal("nobody to look at")
		})
	}
}

// TestPhonePeopleShots draws the list and a card when SHOTS names a folder.
func TestPhonePeopleShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip("SHOTS is not set")
	}
	for _, tag := range words.Tags {
		b := phone(t, demo.Normal, pageChats, tag, Remote{})
		draw := func(name string) {
			shoot(t, filepath.Join(dir, "folks-"+name+"-"+tag+".png"), b.tt.Image())
		}
		draw("chats")
		b = folksOf(t, tag)
		b.click(b.m.T.Net.List)
		draw("list")
		all, _ := b.d.Load(t.Context())
		for _, k := range all.Net.People {
			if len(k.Moments) > 0 && len(k.Contacts) > 0 {
				b.click(k.Name)
				b.tt.Advance(2 * time.Second)
				b.settle()
				draw("card")
				b.click(b.m.T.Memory.OpenMap)
				b.tt.Advance(time.Second)
				b.settle()
				draw("related")
				b.click(b.m.T.Memory.Back)
				b.has(k.Contacts[0].Text)
				break
			}
		}
	}
}

func TestPhoneLibrary(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageHome, tag, Remote{})
			w := b.m.T
			b.has(w.Folks.Title, w.Memory.Title)
			draw := func(name string) {
				if dir := os.Getenv("SHOTS"); dir != "" {
					shoot(t, filepath.Join(dir, "library-"+name+"-"+tag+".png"), b.tt.Image())
				}
			}
			draw("home")
			b.click(w.Folks.Title)
			b.has(w.Net.Search)
			b.m.back()
			b.settle()
			b.click(w.Memory.Title)
			b.tt.Advance(time.Second)
			b.settle()
			draw("map")
			b.click(w.Net.AsList)
			b.tt.Advance(time.Second)
			b.settle()
			got, err := b.d.PhoneMatters(t.Context(), "", "", 0)
			if err != nil || len(got.Matters) == 0 {
				t.Fatal("missing demo matters")
			}
			b.has(got.Matters[0].Title)
			draw("memory")
			b.click(got.Matters[0].Title)
			b.tt.Advance(time.Second)
			b.settle()
			draw("detail")
			b.click(w.Memory.Back)
			b.tt.Advance(time.Second)
			b.settle()
			if u := b.tt.Untracked(); len(u) > 0 {
				t.Errorf("untracked: %v", u)
			}
			if tag != "zh-Hans" && len(b.foreign(tag)) > 0 {
				t.Error("unexpected Chinese text")
			}
			b.m.back()
			b.settle()
			if b.m.page.Peek() != pageHome {
				t.Error("did not return home")
			}
		})
	}
}

func TestPhoneGroups(t *testing.T) {
	groups := phoneGroups([]desk.Thing{{State: "done"}, {Title: "first", State: "waits"}, {State: "open"}, {Title: "second", State: "waits"}})
	if len(groups[0]) != 2 || groups[0][0].Title != "first" || groups[0][1].Title != "second" || len(groups[1]) != 1 || groups[1][0].State != "open" || len(groups[2]) != 1 || groups[2][0].State != "done" {
		t.Fatal(groups)
	}
}

func TestPhonePeopleRings(t *testing.T) {
	work := []desk.Side{{Circle: desk.Work}}
	list := []desk.Known{
		{ID: "unknown", Sides: work},
		{ID: "never", Sides: work, Talk: &desk.Talk{Ring: 3}},
		{ID: "both", Sides: []desk.Side{{Circle: desk.Work}, {Circle: desk.Life}}, Left: "2026-01-01", Talk: &desk.Talk{Ring: 1}},
		{ID: "left", Sides: work, Left: "2026-01-01"},
	}
	if got := phonePeople(list, 3); len(got) != 1 || got[0].ID != "never" {
		t.Fatal(got)
	}
	if got := phonePeople(list, 0); len(got) != 2 || got[0].ID != "unknown" {
		t.Fatal(got)
	}
	if len(phonePeople(list, 2)) != 0 {
		t.Fatal("invented a group")
	}
	got := phoneMapPeople(list, "")
	if len(got) != 3 || got[0].ID != "both" || got[0].In(desk.Work) || !list[2].In(desk.Work) || got[2].ID != "unknown" {
		t.Fatal(got)
	}
	if len(phoneMapPeople(list, desk.Work)) != 2 {
		t.Fatal("included former coworkers")
	}

}

func TestPhonePeopleMap(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := folksOf(t, tag)
			w := b.m.T
			data, err := b.d.Folks(t.Context(), desk.FolksAsk{})
			if err != nil {
				t.Fatal(err)
			}
			often := phoneMapPeople(phonePeople(data.People, 1), "")
			if len(often) == 0 {
				t.Fatal("missing demo contacts")
			}
			b.tt.Advance(time.Second)
			b.settle()
			if dir := os.Getenv("SHOTS"); dir != "" {
				shoot(t, filepath.Join(dir, "people-map-"+tag+".png"), b.tt.Image())
			}
			b.has(w.Net.Me, often[0].Name, w.Net.Work, w.Net.Life)
			b.click(w.Net.List)
			b.has(often[0].Name)
			b.click(w.Net.Graph)
			b.click(often[0].Name)
			b.tt.Advance(2 * time.Second)
			b.settle()
			b.has(w.Memory.With(often[0].Name), w.Memory.OpenMap)
			if u := b.tt.Untracked(); len(u) > 0 {
				t.Fatal(u)
			}
		})
	}
}

type folkEditFixture struct {
	desk.Service
	updated atomic.Bool
}

func (f *folkEditFixture) person() desk.Known {
	k := desk.Known{ID: "merged", Name: "Robin", Sides: []desk.Side{
		{Key: "work1", Name: "Robin", App: "lark", Parts: []desk.Part{{What: "city", Text: "Osaka", Sure: true}}},
		{Key: "life1", Name: "Rob", App: "wechat"},
	}}
	if f.updated.Load() {
		k.Name = "Robin Lee"
		k.Sides[0].Parts[0].Text = "Tokyo"
	}
	return k
}

func (f *folkEditFixture) Folks(context.Context, desk.FolksAsk) (desk.Folks, error) {
	return desk.Folks{People: []desk.Known{f.person(), {ID: "other", Name: "Alex", Sides: []desk.Side{{Key: "work2", Name: "Alex", App: "lark"}}}}, Total: 2}, nil
}

func (f *folkEditFixture) Card(_ context.Context, id string) (desk.Card, error) {
	if id != "merged" {
		return desk.Card{}, desk.ErrGone
	}
	return desk.Card{Person: f.person()}, nil
}

func TestPhoneFolkEditing(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			f := &folkEditFixture{}
			b := phoneWith(t, demo.Normal, pageChats, tag, Remote{}, func(m *Model) { f.Service = m.svc; m.svc = f })
			w := b.m.T
			x := b.m.snap.Peek()
			x.Net = nil
			x.PhoneEdit = false
			b.m.snap.Set(x)
			b.settle()
			b.click(w.Folks.Title)
			b.tt.Advance(time.Second)
			b.settle()
			b.click(w.Net.List)
			b.click("Robin")
			b.tt.Advance(time.Second)
			b.settle()
			b.has("Osaka")
			b.lacks(w.Folks.Edit)
			x.PhoneEdit = true
			b.m.snap.Set(x)
			b.settle()
			b.click(w.Folks.Edit)
			b.has(w.Folks.Merge, w.Folks.Split, w.Net.Parts["boss"], dotted(w.Recall.Title, w.Recall.Note))
			b.click(w.Net.Parts["call"])
			b.has(w.Folks.Save)
			b.click(w.Cancel)
			b.lacks(w.Folks.Save)
			b.click(w.Folks.Edit)
			b.click(w.Folks.Merge)
			b.has(dotted("Alex", w.Net.Apps["lark"]))
			b.click(w.Cancel)
			b.click(w.Folks.Edit)
			b.click(w.Net.Parts["call"])
			f.updated.Store(true)
			b.m.phoneRevision.Set(b.m.phoneRevision.Peek() + 1)
			b.settle()
			b.has("Robin Lee", "Tokyo")
			b.lacks("Osaka")
			b.lacks(w.Folks.Save)
		})
	}
}
