package desk

import "time"

// Agenda is a day or a week: what the user has, what Shikigami asks, who is on
// leave, and when colleagues are taken.
type Agenda struct {
	// Lark: the user's own calendar is one that can be read. Why is why it was
	// not, this time: signin, scope or failed.
	Lark   bool
	Why    string
	Events []Event
	// Unread are calendars of the user that are missing here: google or exchange,
	// which Lark does not give out, or some, which failed this time.
	Unread []string
	Plans  []Agreed
	People []Beside
	Leaves []Gone
	// Before are questions that were settled more than a day ago; those since
	// then are in the snapshot. Ahead are the later times of repeating ones.
	Before []Follow
	Ahead  []Again
	// Colleagues: there is an app that tells when they are taken. Circle are
	// those the user looks at.
	Colleagues bool
	Circle     []Named
}

// Event is an entry of a calendar, with words of others in it. Day and Last are
// set for one of whole days.
type Event struct {
	Title, Where, By string
	From, To         time.Time
	Day, Last        string
	// Leave: they are on leave then.
	Leave bool
}

// Agreed is a date found in messages; Leave says that somebody is away.
type Agreed struct {
	Plan
	Leave bool
}

// Beside is when somebody is taken. Why is set where that cannot be seen.
type Beside struct {
	Named
	Why   string
	Slots []Event
}

// Named is somebody, by the ID of the Known.
type Named struct{ ID, Name string }

// Gone is a leave, with its first and last day.
type Gone struct {
	Named
	Day, Last string
}

// Again is one more time of a repeating question.
type Again struct {
	ID string
	At time.Time
}

// AgendaAsk are the days, and whose calendars come along: "*" for the whole
// circle. Keep is the circle from now on, nil to leave it.
type AgendaAsk struct {
	From time.Time
	Days int
	With []string
	Keep []string
}
