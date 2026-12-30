package desk

import "time"

// Heard is somebody the user only hears about: others pass on what they said.
type Heard struct {
	ID, Name, Side, Does string
	Circle               Circle
	// Via is who passes it on, and so whom to ask.
	Via []Passer
	Last   time.Time
	Words  []Hearsay
}

type Passer struct{ Key, Name string }

// Hearsay is one thing that was passed on. Kind is said, wanted, did or
// promised; Due is a day, as 2006-01-02, or empty.
type Hearsay struct {
	By, App, Where  string
	At                 time.Time
	Kind, Text, Due    string
	Done               bool
}

// NoteHeard changes one of them. Tag is via or is with the Person, drop, or
// quiet, where ID is an app and Text on or off.
const NoteHeard Verb = "pp-heard"
