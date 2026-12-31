package desk

import "time"

// Dates are the meetings and deadlines found in messages and mails.
type Dates struct {
	On bool
	// Reads are the places it looks at, by name.
	Reads []string
	// Trouble is why it does not look now: the names are those of words.Dates.
	Trouble string
	// Made are those that are kept, Gone those that others called off.
	Made, Gone []Plan
	// Write is what the calendar has yet to follow, for the app to do.
	Write []Entry
	// Move are the steps in which entries of this Mac go to the calendar of the
	// chat app.
	Move []Step
	// Place is where what has an hour goes: "mac", "far" for the calendar of
	// the chat app, or empty while that is not decided. Reach says that there is
	// one.
	Place string
	Reach bool
	// Stuck is why that calendar cannot be written: the names are those of
	// words.Dates.
	Stuck string
	// Clash are those that overlap with something else.
	Clash []Clash
}

// Step is "check", whether the entry is as it was written, or "take", which
// takes it out of this Mac.
type Step struct {
	Entry
	Step string
}

// Clash is a plan and what it overlaps with for so many minutes; Other is empty
// for something in the user's own calendar.
type Clash struct {
	Plan
	Minutes int
	Other   string
}

// Entry is a plan to write into the calendar, or to take out when Off.
type Entry struct {
	Plan
	Off bool
	// Ref and Was are its name there and how it was written; Was is nil if it
	// never was.
	Ref string
	Was *struct {
		Title string
		When
	}
}

// Plan is one of them. Title, Where, Who and Quote hold words of others.
type Plan struct {
	ID, Title, Where, Who, Quote string
	Said                         time.Time
	When
	Moved bool
	// Yours: the user changed it in the calendar, so it is left alone.
	Yours bool
	// Waiting: it is not in the calendar yet.
	Waiting bool
	// Invited: they sent an invitation for it, so there is no second entry.
	Invited bool
}

// When is a moment or a whole day, as 2006-01-02; neither if it is not known.
// To is the last day, if there is more than one.
type When struct {
	At      time.Time
	Day, To string
}

const (
	DatesOn  Verb = "dt-on"
	DatesOff Verb = "dt-off"
	DateUndo Verb = "dt-undo"
	// DateNew keeps what the user wrote; Text is Kept of a Draft.
	DateNew Verb = "dt-new"
	// DatePlace has Text "mac" or "far"; DateNoted is said of a clash.
	DatePlace Verb = "dt-place"
	DateNoted Verb = "dt-noted"
	// DateWrote says what came of writing an entry.
	DateWrote Verb = "dt-wrote"
)
