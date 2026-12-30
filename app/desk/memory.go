package desk

import (
	"context"
	"time"
)

// Rememberer is a service that can look things up again. That of a phone
// cannot: what is remembered stays on the Mac.
type Rememberer interface {
	// Things are the matters, newest first; with the key of a person or a chat
	// only those with them.
	Things(ctx context.Context, who string) (Things, error)
	Thing(ctx context.Context, id string) (Thing, error)
	// Look finds matters, people, chats, sessions, notes, dates and to-dos, and
	// asks no AI.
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
}

// Thing is a matter over all its days.
type Thing struct {
	ID, Title, Outcome string
	State              string // done, open or waits
	Waits              string // for whom
	Circle             Circle
	From, To           time.Time
	People             []Someone
	Steps              []Turn
	Links              []Tie
	// Parts were matters of their own until the user made them part of it.
	Parts []Someone
	Maybe []Guess
}

// Guess is what may belong to a matter; the user says whether it does.
type Guess struct {
	Kind, Ref, Title, Line string // matter, date or todo
	At                     time.Time
	Why                    string // number, chat, session, person or words
}

type Someone struct{ ID, Name string }

// Turn is what came of it on one day.
type Turn struct {
	At          time.Time
	Text, Where string
	App, Chat   string
	Session     string
	SessionName string
}

// Tie is something that belongs to a matter, and why.
type Tie struct {
	Kind string // person, session, chat, note, date or todo
	// Ref is what Untie takes, ID what opens it, empty for what is gone.
	Ref, ID, App, Name string
	At                 time.Time
	Why                string // with, named, asked, worked, cited, agreed or said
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
	// Belongs says that what is of the kind in Tag and has the ref in Text is
	// part of a matter; another matter becomes one with it. Differs says that
	// it is not, and it is not suggested again.
	Belongs Verb = "mm-yes"
	Differs Verb = "mm-no"
	// Split takes the matter in Text out again.
	Split Verb = "mm-split"
)
