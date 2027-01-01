package view

import (
	"os"
	"path/filepath"
	"strings"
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
		draw("list")
		all, _ := b.d.Load(t.Context())
		for _, k := range all.Net.People {
			if len(k.Moments) > 0 && len(k.Contacts) > 0 {
				b.click(k.Name)
				b.tt.Advance(2 * time.Second)
				b.settle()
				draw("card")
				b.click(b.m.T.Memory.Title)
				b.tt.Advance(time.Second)
				b.settle()
				draw("related")
				b.click(b.m.T.Recall.About)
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
			got, err := b.d.PhoneMatters(t.Context(), "", "", 0)
			if err != nil || len(got.Matters) == 0 {
				t.Fatal("missing demo matters")
			}
			b.has(got.Matters[0].Title)
			draw("memory")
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
