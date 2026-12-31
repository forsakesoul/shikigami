package desk

import (
	"encoding/json"
	"time"
)

// Heard is somebody the user only hears about: others pass on what they said.
type Heard struct {
	ID, Name, Side, Does string
	Circle               Circle
	// Via is who passes it on, and so whom to ask.
	Via   []Passer
	Last  time.Time
	Words []Hearsay
}

// UnmarshalJSON is as that of Side.
func (x *Heard) UnmarshalJSON(b []byte) error {
	type plain Heard
	var y struct {
		plain
		Unsorted bool
	}
	if err := json.Unmarshal(b, &y); err != nil {
		return err
	}
	if *x = Heard(y.plain); y.Unsorted {
		x.Circle = Unsorted
	}
	return nil
}

type Passer struct{ Key, Name string }

// Hearsay is one thing that was passed on. Kind is said, did or
// todo; Due is a day, as 2006-01-02, or empty.
type Hearsay struct {
	By, App, Where  string
	At              time.Time
	Kind, Text, Due string
	Done            bool
}

// NoteHeard changes one of them: Tag is via or is with the Person, or drop.
// With on or off, and no ID, it is about noting anybody of that kind.
const NoteHeard Verb = "pp-heard"
