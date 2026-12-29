package desk

import "time"

// Away is the user's own leave: the one that is set, or, for a while, what
// happened in the last one.
type Away struct {
	On    bool
	Days  string   // as the service writes them
	Rules []string // who decides what meanwhile
	// Decided is what others decided for the user, Did what the sessions did by
	// themselves. Both only once it is over.
	Decided []Settled
	Did     []Deed
}

// Settled is a request that somebody else answered for the user.
type Settled struct {
	ID, Text, Who string
	At            time.Time
	Answer        string // yes, no or words
	Said          string // what they wrote
	Begun         bool   // the session said that it started
	Change        bool   // the user can still make it a no
}

// Deed is a step that a session noted, with how to take it back.
type Deed struct {
	Text, Undo, By string
	At             time.Time
}
