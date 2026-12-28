package desk

import "time"

// Dates are the meetings and deadlines found in messages and mails.
type Dates struct {
	On bool
	// Trouble is why it does not look now: the names are those of words.Dates.
	Trouble string
	// Asks are those that are not clear, Made those that are kept.
	Asks, Made []Plan
	// Write is what the calendar has yet to follow, for the app to do.
	Write []Entry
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
	// Why it is asked: open, time, zone, stranger, cancelled or moved.
	Why string
	// Old is when it stands in the calendar, for a question about that.
	Old When
	// Tried: the time that the user typed was not understood.
	Tried bool
	Moved bool
	// Yours: the user changed it in the calendar, so it is left alone.
	Yours bool
	// Waiting: it is not in the calendar yet.
	Waiting bool
}

// When is a moment or a whole day, as 2006-01-02; neither if it is not known.
type When struct {
	At  time.Time
	Day string
}

const (
	DatesOn  Verb = "dt-on"
	DatesOff Verb = "dt-off"
	DateYes  Verb = "dt-yes"
	DateNo   Verb = "dt-no"
	DateUndo Verb = "dt-undo"
	// DateWrote says what came of writing an entry.
	DateWrote Verb = "dt-wrote"
)
