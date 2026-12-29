package desk

import "time"

// Handover is the note with which the user hands over what is open before a
// leave. Each person's part goes out once the user has seen it and agrees.
type Handover struct {
	Days  string
	State string // making, ready or failed
	Why   string // of failed, as in Dates.Trouble
	// Missed is how many open things are in nobody's part and not in Rest.
	Missed int
	// Choices are those who decide something meanwhile.
	Choices []Heir
	People  []Portion
	// Rest waits for the user, unless they give it to somebody.
	Rest []Piece
}

type Heir struct{ ID, Name string }

// Portion is what one person gets. Unsure: nobody knows whether it arrived.
type Portion struct {
	Heir
	Sent   time.Time
	Unsure bool
	Pieces []Piece
}

// Piece is one matter. Own: only the user decides it. Unclear: the project is
// not known.
type Piece struct {
	ID, Title, Stands, May, Project string
	Links                           []string
	Own, Unclear                    bool
}

const (
	HandMake Verb = "ho-make" // writes it anew
	HandTo   Verb = "ho-to"   // Text: the ID of a person, or empty to keep it
	HandEdit Verb = "ho-edit" // Text: title, stands, may and links as JSON
	HandSend Verb = "ho-send" // ID: a person
)
