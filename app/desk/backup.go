package desk

import (
	"errors"
	"time"
)

// Backup is the copies of the user's data on this Mac.
type Backup struct {
	// Failed: the last one could not be made.
	Failed bool
	// List has the newest first.
	List []Copy
	// Last is what going back to one did, for a day; nil when there was none.
	Last *WentBack
}

// Copy is how everything was at a time. Why: "day", "update" (before one) or
// "back" (before going back to another). Gaps: part of it could not be read.
// Newer: it is from a newer Shikigami, which has to be there first.
type Copy struct {
	ID          string
	At          time.Time
	Why         string
	Version     string
	Gaps, Newer bool
}

// WentBack says when, and to when. Other names the apps that were left as they
// are, since another account is signed in there now.
type WentBack struct {
	At, To time.Time
	Other  []string
	// Moved: what is here now is from another computer. Failed: part of it
	// could not be put in place.
	Moved, Failed bool
	// People: how many colleagues in Lark were found again after Moved, of all
	// that something is noted about. Busy: it still looks.
	People struct {
		Met, All int
		Busy     bool
	}
}

// GoBack has the choices, the covered chats and what is known of people be as
// in the copy with the ID, and pauses everything. It asks first.
const GoBack Verb = "bk-back"

// SaveCopy writes one file to take along, OpenCopy goes back to what is in
// one and asks first. ID is its path, Text the password, which is kept nowhere.
const (
	SaveCopy Verb = "bk-save"
	OpenCopy Verb = "bk-open"
)

// What can be wrong with such a file.
var (
	ErrPassword = errors.New("wrong password") // or it was damaged: nobody can tell
	ErrFile     = errors.New("no backup")
	ErrNewer    = errors.New("from a newer version")
)
