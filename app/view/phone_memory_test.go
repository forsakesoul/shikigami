package view

import (
	"context"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

type shelfFixture struct {
	desk.Service
	answers atomic.Int32
	edit    bool
	updated atomic.Bool
}

func (f *shelfFixture) Load(ctx context.Context) (desk.Snapshot, error) {
	x, err := f.Service.Load(ctx)
	x.PhoneLibrary = true
	x.PhoneEdit = f.edit
	return x, err
}

func (f *shelfFixture) Library(_ context.Context, by, key, kind, q string, from int) (desk.LibraryPage, error) {
	var x desk.LibraryPage
	hit := desk.Hit{Kind: "matter", Ref: "one", Title: "Source one"}
	switch {
	case by == "list" && key == "" && kind == "" && q == "" && from == 0:
		x.Things = desk.Things{Matters: []desk.Thing{{ID: "one", Title: "First matter"}}, Total: 1}
		if f.updated.Load() {
			x.Things.Matters[0].Title = "Updated matter"
		} else {
			pair := &desk.Pair{ID: "suggestion"}
			pair.A.ID, pair.A.Title = "one", "Proposal A"
			pair.B.ID, pair.B.Title = "two", "Proposal B"
			x.Things.Pair = pair
		}
	case by == "detail" && key == "one" && kind == "":
		x.Thing = desk.Thing{ID: key, Title: "First matter", Steps: []desk.Turn{{ID: "day", Apart: true, Text: "First step"}, {ID: "fixed", Text: "Last step"}}, Origins: []desk.Whence{{Made: "said", Name: "Hidden quote"}, {Kind: "recording", Name: "Hidden audio"}}}
	case by == "map" && key == "" && kind == "":
		x.Around = desk.Around{Centre: &desk.Mote{N: 1}, Near: []desk.Mote{{Kind: "word", Ref: "flight", Name: "Flight"}}}
	case by == "look" && q == "flight" && key == "" && kind == "":
		x.Hits.Hits = []desk.Hit{hit, {Kind: "recording", Title: "Hidden audio"}}
	case by == "answer" && q == "flight" && key == "" && kind == "":
		f.answers.Add(1)
		hit.Title = "Answer source"
		x.Said = desk.Said{Text: "Sorted out", From: []desk.Hit{hit}}
	default:
		return x, fmt.Errorf("unexpected Library(%q,%q,%q,%q,%d)", by, key, kind, q, from)
	}
	return x, nil
}

func TestPhoneMemoryVisits(t *testing.T) {
	f := &shelfFixture{}
	b := phoneWith(t, demo.Normal, pageHome, "en", Remote{}, func(m *Model) { f.Service = m.svc; m.svc = f })
	w := b.m.T
	b.click(w.Memory.Title)
	b.has(w.Memory.Recent)
	b.click(w.Net.AsList)
	b.has("First matter")
	b.lacks(w.Memory.Same)
	b.click(w.Net.AsMap)
	b.has(w.Memory.Recent, "Flight")
	b.click(w.Memory.PhoneFind)
	b.click(w.Memory.PhoneAsk)
	b.tt.Type("flight")
	b.settleFor(400 * time.Millisecond)
	b.has("Source one")
	b.lacks("Hidden audio")
	b.click(w.Memory.Answer)
	b.tt.Advance(time.Second)
	b.settle()
	b.has("Sorted out", "Answer source")
	b.click("Answer source")
	b.has("First step", "Last step")
	b.lacks(w.Memory.Rename)
	b.lacks(w.Memory.Forget)
	b.lacks(w.Memory.Split)
	b.lacks("Hidden quote")
	b.lacks("Hidden audio")
	b.click(w.Memory.Back)
	b.has("Sorted out")
	if f.answers.Load() != 1 {
		t.Error("returning to an answer asked again")
	}
}

func TestPhoneMemoryEditing(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			f := &shelfFixture{edit: true}
			b := phoneWith(t, demo.Normal, pageHome, tag, Remote{}, func(m *Model) { f.Service = m.svc; m.svc = f })
			w := b.m.T
			b.click(w.Memory.Title)
			b.has(w.Memory.Recent)
			b.click(w.Net.AsList)
			b.has(w.Memory.Same, w.Memory.SameNo, w.Memory.SameYes, "Proposal B")
			b.click("Proposal A")
			b.tt.Advance(time.Second)
			b.settle()
			b.has(w.Memory.Rename, w.Memory.Forget, w.Memory.Split)
			b.click(w.Memory.Rename)
			b.has(w.Memory.Save, w.Cancel)

			// Simulate the root acknowledging an edit while a draft is open.
			f.updated.Store(true)
			b.m.phoneRevision.Set(b.m.phoneRevision.Peek() + 1)
			b.settle()
			b.has("Updated matter")
			b.lacks("First step")
			b.lacks(w.Memory.Save)
			b.lacks(w.Memory.Same)
		})
	}
}
