package desk

import "time"

// Heard is somebody the user only hears about: others pass on what they said.
type Heard struct {
	ID, Name, Side, Does string
	Circle               Circle
	// Via is who passes it on, and so whom to ask.
	Via []Passer
	// Is is the key of the account they turned out to have.
	Is     string
	Joined bool // of two, which can be taken apart
	Last   time.Time
	Words  []Hearsay
}

type Passer struct{ Key, Name string }

// Hearsay is one thing that was passed on. Kind is said, wanted, did or
// promised; Due is a day, as 2006-01-02, or empty.
type Hearsay struct {
	ID, By, App, Where string
	At                 time.Time
	Kind, Text, Due    string
	Done               bool
}

// NoteHeard changes one of them. Tag is name, side or does with the Text; via
// or is with the Person; same with the Person as the other one; apart, drop;
// done or open with the ID of a promise as Text; or quiet, where ID is an app
// and Text on or off.
const NoteHeard Verb = "pp-heard"
