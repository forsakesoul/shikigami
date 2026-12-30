package desk

import "time"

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
}

// GoBack has the choices, the covered chats and what is known of people be as
// in the copy with the ID, and pauses everything. It asks first.
const GoBack Verb = "bk-back"
