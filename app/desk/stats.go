package desk

import "time"

// How the anonymous count stands.
const (
	StatsAsk    = "ask"   // the user has not seen what it says, or what is new in it
	StatsWaits  = "waits" // for the day after that
	StatsOn     = "on"
	StatsOff    = "off"
	StatsBanned = "banned"
)

// Stats is what shikigami says of the anonymous count. State is empty while
// that is not known, also with a shikigami that has none.
type Stats struct {
	State string
	// By is who banned it: admin, file or environment. Path is the file.
	By, Path string
	// At is when Next goes out, which is the report letter for letter.
	At   time.Time `json:"-"`
	Next string
	// Again: the user agreed before, and what this version adds is still to be
	// explained. Next goes out meanwhile without it, Like is the one with it.
	Again bool
	Like  string
	// Pop: the user has not closed the window that asks, nor answered.
	Pop bool
	// Counted: this is not a test or a run from source.
	Counted bool
}
