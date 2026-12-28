// Package book has the calendar of this Mac follow the plans that on-call keeps.
// The app does it, as its signature stays the same and with it the user's yes.
package book

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/internal/planner"
)

// Service is the part of the on-call service it needs.
type Service interface {
	Load(context.Context) (desk.Snapshot, error)
	Do(context.Context, desk.Action) (*desk.Question, error)
}

// Book writes one plan after the other.
type Book struct {
	Service Service
	Planner planner.Planner
	// Names are the calendar's name and how a day is written, in the app's
	// language. They are asked for at every write.
	Names func() (list string, day func(time.Time) string)
	// Changed hears whether the user lets the app write.
	Changed func(planner.Access)

	mu     sync.Mutex
	access planner.Access
}

// Run follows until ctx ends: at every word on news, and once a minute, as the
// permission is given and taken in the system's settings.
func (b *Book) Run(ctx context.Context, news <-chan struct{}) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	for {
		b.look()
		b.write(ctx)
		select {
		case <-ctx.Done():
			return
		case <-news:
		case <-tick.C:
		}
	}
}

func (b *Book) look() planner.Access {
	a, err := b.Planner.Access()
	if err != nil {
		log.Println("calendar:", err)
		a = planner.Denied
	}
	b.set(a)
	return a
}

func (b *Book) set(a planner.Access) {
	b.mu.Lock()
	same := b.access == a
	b.access = a
	b.mu.Unlock()
	if !same && b.Changed != nil {
		b.Changed(a)
	}
}

// Ask has macOS ask the user. It returns once they answered.
func (b *Book) Ask(ctx context.Context) {
	a, err := b.Planner.Ask(ctx)
	if err != nil {
		log.Println("calendar:", err)
		return
	}
	b.set(a)
}

func (b *Book) write(ctx context.Context) {
	s, err := b.Service.Load(ctx)
	if err != nil || s.Dates == nil || s.ReadOnly || len(s.Dates.Write) == 0 || b.look() != planner.Granted {
		return
	}
	for _, e := range s.Dates.Write {
		if ctx.Err() != nil {
			return
		}
		got, err := b.one(ctx, e)
		if err != nil {
			// The next look tries again. The plan stands as not written yet.
			log.Println("calendar:", err)
			continue
		}
		if _, err := b.Service.Do(ctx, desk.Action{Do: desk.DateWrote, ID: e.ID, Text: got}); err != nil {
			log.Println("calendar:", err)
			return
		}
	}
}

// one writes an entry and returns what to say of it.
func (b *Book) one(ctx context.Context, e desk.Entry) (string, error) {
	list, day := b.Names()
	x := planner.Entry{List: list, Title: e.Title, Note: note(e.Plan, day), Start: e.At, Day: e.Day}
	if e.Was != nil {
		x.Old = &planner.Written{Ref: e.Ref, Title: e.Was.Title, Start: e.Was.At, Day: e.Was.Day}
	}
	said := map[string]any{"title": e.Title, "day": e.Day, "off": e.Off}
	if !e.At.IsZero() {
		said["at"] = e.At
	}
	var err error
	if e.Off {
		if err = b.Planner.Remove(ctx, x); err == nil {
			said["got"] = "removed"
		}
	} else {
		var ref string
		if ref, err = b.Planner.Put(ctx, x); err == nil {
			said["ref"] = ref
		}
	}
	if errors.Is(err, planner.ErrHands) {
		said["got"], err = "hands", nil
	}
	if err != nil {
		return "", err
	}
	out, err := json.Marshal(said)
	return string(out), err
}

// note says where it comes from. What was written stays on this Mac: a calendar
// goes to other devices, and may be shared.
func note(p desk.Plan, day func(time.Time) string) string {
	parts := []string{p.Who}
	if p.Where != p.Who {
		parts = append(parts, p.Where)
	}
	if !p.Said.IsZero() {
		parts = append(parts, day(p.Said.Local()))
	}
	return strings.Trim(strings.Join(parts, " · "), " ·")
}
