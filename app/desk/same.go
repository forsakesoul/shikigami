package desk

import (
	"errors"
	"time"
)

// Routine is a kind of work that a session would do again, as it proposes it.
type Routine struct{ Project, Text string }

// Pass is the user's yes to a kind of work, for every session in one project
// until a time. It is given in the window of the app alone, and the app keeps
// it: whatever a session writes into the files of the service allows nothing.
type Pass struct {
	ID      string    `json:"id"`
	Project string    `json:"project"`
	Text    string    `json:"text"`
	At      time.Time `json:"at"`
	Until   time.Time `json:"until"`
}

func (p Pass) Key() string { return p.ID }

func (p Pass) Holds(now time.Time) bool { return p.Until.After(now) }

// AgreeSame gives a Pass; see Service.Share.
const AgreeSame Verb = "sm-give"

// ErrNotOwner: whoever sits there did not prove that it is their computer, with
// Touch ID or the password. Nothing was agreed to.
var ErrNotOwner = errors.New("not proved")

// ErrNever: what cannot be undone is agreed to each time.
var ErrNever = errors.New("never for a kind of work")
