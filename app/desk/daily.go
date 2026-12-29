package desk

import "time"

// Daily is what was done for the user on a day: from four in the morning to
// four in the next.
type Daily struct {
	// Day is which, as 2026-12-28, Today the one now, and First the earliest
	// that anything is known of.
	Day, Today, First string
	// Days are those that have something, and how many matters.
	Days map[string]int
	// People is with how many it was, Sent how many messages an AI sent, and
	// Hours how many in each hour of the clock.
	People, Sent int
	Hours        []int
	// Ready: it was put into matters. Partial: the day was not over then.
	Ready, Partial bool
	Made           time.Time
	Headline       string
	// Trouble is why there are only numbers.
	Trouble string
	Matters []Handled
	Decided []Decided
	Open    []Unfinished
}

// Handled is one thing that was seen to. State is done, open or waits.
type Handled struct {
	ID, Title, Outcome, State string
	// Waits is whom it waits for: "me" is the user.
	Waits string
	// Who is the key of the person it was with, empty for a group and for the
	// user's own work, which has no name either.
	Who, Name string
	Group     bool
	Others    []string
	App       App
	Chat      string
	Where     string
	From, To  time.Time
	// Sent is how many messages an AI sent in that chat that day.
	Sent                 int
	Session, SessionName string
	Life                 bool
	Again                bool // it began on another day
}

// Decided is what the user said to a request. How is yes, no or words.
type Decided struct {
	Text, How, Words string
	At               time.Time
	Session, Name    string
}

// Unfinished is what was open across the sessions when the report was made.
// Waits is empty while it is being worked on.
type Unfinished struct {
	Text, Waits, Session, Name string
	Since                      time.Time
}
