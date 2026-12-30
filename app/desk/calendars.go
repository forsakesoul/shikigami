package desk

import "time"

// Calendar is somebody's day, as far as they let the user see it.
type Calendar struct {
	// ID is that of the Known, "me" for the user.
	ID, Name string
	// State is leave, busy, clear, blank for an empty calendar, or unseen. Line
	// says it in words, for the user only.
	State, Line string
	Slots       []Slot
}

// Slot is a time that is taken today. Title is empty where they do not show it.
type Slot struct {
	From, To time.Time
	Whole    bool
	Title    string
}

// Calendars are days beside each other.
type Calendars struct{ People []Calendar }

// MostCalendars is how many colleagues can be beside each other.
const MostCalendars = 5
