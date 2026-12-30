package desk

import (
	"context"
	"time"
)

// Rememberer is a service that can look things up again. That of a phone
// cannot: what is remembered stays on the Mac.
type Rememberer interface {
	// Things are the matters, newest first; with the key of a person only
	// those with them.
	Things(ctx context.Context, who string) (Things, error)
	Thing(ctx context.Context, id string) (Thing, error)
	// Look finds matters, people, sessions, notes and dates, and asks no AI.
	Look(ctx context.Context, query string) (Hits, error)
	// Answer has an AI say it in one sentence from what was found, with an
	// empty text where that does not answer the question.
	Answer(ctx context.Context, query string) (Said, error)
}

// Memory is nil in a snapshot when shikigami is too old to have one.
type Memory struct{}

type Things struct {
	Matters []Thing
	Total   int
	// Pair may be one matter, which only the user can tell; nil if there is
	// nothing to ask.
	Pair *Pair
}

type Pair struct {
	ID   string
	A, B struct {
		ID, Title, Outcome string
		To                 time.Time
	}
}

// Thing is a matter over all its days.
type Thing struct {
	ID, Title, Outcome string
	State              string // done, open or waits
	Waits              string // for whom
	Quiet              bool   // nothing was heard of it for long, and it is not over
	Circle             Circle
	From, To           time.Time
	People             []Someone
	Steps              []Turn
	Links              []Tie
}

type Someone struct{ ID, Name string }

// Turn is what came of it on one day.
type Turn struct {
	// ID is what SplitThing takes. Apart: it can be taken out.
	ID          string
	Apart       bool
	At          time.Time
	Text, Where string
	App, Chat   string
	Session     string
	SessionName string
}

// Tie is something that belongs to a matter, and why.
type Tie struct {
	Kind string // person, session, chat, note or date
	// Ref is what Untie takes, ID what opens it, empty for what is gone.
	Ref, ID, App, Name string
	At                 time.Time
	Why                string // with, named, asked, worked, cited, agreed or about
}

// Hit is something that was found.
type Hit struct {
	Kind, Ref, Title, Line string
	At                     Moment
	// Weak: only one word of the question fits.
	Weak bool
}

type Hits struct{ Hits []Hit }

type Said struct {
	Text string
	From []Hit
}

// Moment is a time that may be missing.
type Moment struct{ time.Time }

func (m *Moment) UnmarshalJSON(b []byte) error {
	if string(b) == `""` {
		return nil
	}
	return m.Time.UnmarshalJSON(b)
}

const (
	// NameThing calls a matter what is in Text; empty takes that back.
	NameThing Verb = "mm-name"
	// Untie parts what is of the kind in Tag and has the ref in Text from it.
	Untie Verb = "mm-cut"
	// ForgetThing takes a matter out for good.
	ForgetThing Verb = "mm-forget"
	// SameThing says that the two of a Pair are one matter, OtherThing that
	// they are not. SameThing takes OtherThing and SplitThing back: then its ID
	// is that of the pair, or of the day and the matter with a colon between.
	SameThing  Verb = "mm-same"
	OtherThing Verb = "mm-two"
	// SplitThing makes the day in Text a matter of its own.
	SplitThing Verb = "mm-split"
)
