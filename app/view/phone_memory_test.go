package view

import (
	"context"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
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
		x.Thing = desk.Thing{ID: key, Title: "First matter", State: "waits", Steps: []desk.Turn{{ID: "day", Apart: true, Text: "First step"}, {ID: "fixed", Text: "Last step"}}, Origins: []desk.Whence{{Made: "said", Name: "Hidden quote"}, {Kind: "recording", Name: "Hidden audio"}}}
	case by == "map" && key == "" && kind == "":
		x.Around = desk.Around{
			Centre: &desk.Mote{Kind: "home", N: 1},
			Near:   []desk.Mote{{Kind: "recording", Ref: "private", Name: "Hidden audio"}, {Kind: "word", Ref: "flight", Name: "Flight"}},
			Far:    []desk.Mote{{Kind: "matter", Ref: "one", Name: "Outer matter", Of: []desk.Bond{{I: 0, Why: "given"}, {I: 1, Why: "topic"}, {I: 9}}}},
		}
	case by == "map" && key == "one" && kind == "matter":
		x.Around = desk.Around{Centre: &desk.Mote{Kind: "matter", Ref: key, Name: "Outer matter", Line: "Focused summary"}}
	case by == "look" && q == "flight" && key == "" && kind == "":
		x.Hits.Hits = []desk.Hit{hit, {Kind: "recording", Title: "Hidden audio"}}
	case by == "answer" && q == "flight" && key == "" && kind == "":
		f.answers.Add(1)
		hit.Title = "Answer source"
		x.Said = desk.Said{Text: "Sorted out", From: []desk.Hit{hit, {Kind: "recording", Title: "Hidden audio"}}}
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
	b.has("First matter", w.Memory.Open)
	b.lacks(w.Memory.Same)
	b.click(w.Net.AsMap)
	b.has(w.Memory.Recent, "Flight")
	b.lacks(w.Memory.PhoneFind)
	b.click(w.Memory.PhoneAsk)
	b.tt.Type("fli")
	b.settle()
	b.tt.Type("ght")
	b.settleFor(400 * time.Millisecond)
	b.has("Source one")
	b.lacks("Hidden audio")
	b.has(w.Memory.Answer)
	b.tt.Key(0, ui.KeyEnter)
	b.tt.Advance(time.Second)
	b.settle()
	b.has("Sorted out", "Answer source", w.Memory.Found, "Source one")
	b.lacks("Hidden audio")
	b.snapshot(t, "memory-answer")
	b.click("Answer source")
	b.tt.Advance(time.Second)
	b.settle()
	b.has("First step", "Last step", w.Memory.Came, w.Memory.Steps, w.Memory.PhoneWaiting)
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

func TestPhoneMemoryRings(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			f := &shelfFixture{}
			b := phoneWith(t, demo.Normal, pageHome, tag, Remote{}, func(m *Model) { f.Service = m.svc; m.svc = f })
			w := b.m.T
			b.click(w.Memory.Title)
			b.has(w.Memory.Recent, "Flight", "Outer matter")
			b.lacks("Hidden audio")
			b.click("Outer matter")
			b.has(w.Memory.Why["topic"], w.Memory.OpenMap)
			b.lacks(w.Memory.Why["given"])
			b.snapshot(t, "memory-reason-"+tag)
			b.click("Outer matter")
			b.tt.Advance(time.Second)
			b.settle()
			b.has("Focused summary", w.Memory.Story)
			b.click(w.Memory.Back)
			b.tt.Advance(time.Second)
			b.settle()
			b.has("Flight")
		})
	}
}

func TestPhoneMemoryDenseLayout(t *testing.T) {
	a := desk.Around{Centre: &desk.Mote{Kind: "matter", Name: "A long name for the centre of the map"}}
	for i := range 8 {
		a.Near = append(a.Near, desk.Mote{Kind: "matter", Name: fmt.Sprintf("Long running matter number %d", i), State: "open", Waits: "me"})
		a.Far = append(a.Far, desk.Mote{Kind: "project", Name: fmt.Sprintf("Related project number %d", i), Of: []desk.Bond{{I: i}, {I: (i + 1) % 8}}})
	}
	for _, width := range []float32{288, 343, 358, 398} {
		all, height := phoneBerths(a, width)
		if len(all) != 17 || len(phoneStrands(a, all, width, height)) != 24 {
			t.Fatal("missing nodes or bonds")
		}
		for _, l := range phoneStrands(a, all, width, height) {
			for j := range 101 {
				x, y := along(all[l.from], all[l.to], l.bend, float32(j)/100)
				if x < 0 || y < 0 || x > width || y > height {
					t.Fatalf("clipped line: %v %v", x, y)
				}
			}
		}
		for i, b := range all {
			r := b.box(0)
			if r.x0 < 0 || r.x1 > width || r.y0 < 0 || r.y1 > height {
				t.Fatalf("outside canvas: %+v", r)
			}
			for _, other := range all[i+1:] {
				if r.hits(other.box(0), 0) {
					t.Fatalf("overlap: %+v %+v", b, other)
				}
			}
		}
	}
}
