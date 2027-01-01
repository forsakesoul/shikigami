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
	// Kind is what it is only about, as in DailyAsk. Split is how the user wants
	// the matters put together: project, person or group.
	Kind, Split string
	// Sent is how many messages an AI sent, and Hours how many in each hour of
	// the clock.
	Sent  int
	Hours []int
	// Span is "week" for seven days in one, from From to To. Making: they are
	// still being put together, and each matter stands for itself.
	Span, From, To string
	Making         bool
	// Year is the one whose review can be opened from here, 0 for none.
	Year int
	// Ready: it was put into matters. Partial: the day was not over then.
	Ready, Partial bool
	Made           time.Time
	Headline       string
	// Trouble is why there are only numbers.
	Trouble string
	// Names is what the user calls a project, where that is not its folder.
	Names   map[string]string
	Matters []Handled
	Decided []Decided
	// Lapsed is what waited for the user until it was too late for a yes.
	Lapsed []Lapsed
	Open   []Unfinished
	// Meetings are the recorded ones of that day.
	Meetings []Met
	// Steps are what sessions did without asking, with how to undo each. Kept
	// for two weeks.
	Steps []Alone
}

// Met is a recorded meeting: what was decided there, and how many things are to
// be done or still open. Without Exact, At is when its summary was made.
type Met struct {
	ID, Title   string
	At          time.Time
	Exact       bool
	Decided     []string
	Tasks, Open int
}

// DailyAsk is which report: of a day, empty for the last one. With Kind
// (project, person or group) and Key it is only about that one. By keeps a new
// way to put the matters together.
// Span is "week" for the seven days from Day on, or up to now.
type DailyAsk struct{ Day, Kind, Key, By, Span string }

// Alone is one of them. Name is empty for a session without a title, and
// Session on a phone.
type Alone struct {
	Text, Undo, Session, Name string
	// Under is the kind of work that the user had agreed to, if it was that.
	Under string
	At    time.Time
}

// Handled is one thing that was seen to. State is done, open or waits.
type Handled struct {
	ID, Title, Outcome, State string
	// Whole: Outcome is a sentence that can stand alone. Topic is the part of
	// the project it is about. Stage is how far a change got: live, test, merged
	// or branch, empty where nothing says.
	Whole        bool
	Topic, Stage string
	Commits      []string
	// Guarded: it says something that would help an attacker. A copy leaves it out.
	Guarded bool
	// Told is what each day said of it, in a week. Minor: the summary of the
	// week leaves it out.
	Told  []Told
	Minor bool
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
	// Project, Person and Room are what it belongs to, empty for none. The last
	// two are keys.
	Project, Person, Room string
	Life                  bool
	Again                 bool // it began on another day
	Fate
}

// Told is what the report of a day said.
type Told struct{ Day, Text string }

// Fate is what became of something since the report was made. State is as of
// now; the rest of it is as it was told that day.
type Fate struct {
	// Key is what MarkDone and MarkOpen take, empty from an old shikigami.
	Key string
	// Ended is when it was over, zero where the report said so itself, and
	// EndedDay the day that belongs to. EndedBy is where that shows: user,
	// session, board, chat, report or answer. EndedFrom names it.
	Ended                                  time.Time
	EndedDay, EndedBy, EndedFrom, EndedWhy string
	// Quiet: nothing was heard of it for days, Last was the last time.
	Quiet bool
	Last  time.Time
}

// Decided is what the user said to a request. How is yes, no or words.
type Decided struct {
	Text, How, Words string
	At               time.Time
	Session, Name    string
}

// Lapsed is a request that nobody answered. At is when it lapsed.
type Lapsed struct {
	Text, Session, Name string
	At                  time.Time
}

// Unfinished is what was open across the sessions when the report was made.
// Waits is empty while it is being worked on.
type Unfinished struct {
	Text, Waits, Session, Name string
	Project, Person, Room      string // as in Handled
	Since                      time.Time
	State                      string // done once it is over
	Fate
}

// Year is the review of a year, counted and not written by an AI.
type Year struct {
	Year int
	// From and To are the days it was counted from and to.
	From, To string
	// Matters counts one that took several days once. People is with how many.
	Matters, People int
	Top             []Tally // those most matters were with
	Busiest         struct {
		Day string
		N   int
	}
	Days map[string]int
	// Latest is the latest at night that an AI wrote something, zero for never.
	Latest time.Time
	// Sent is how many messages an AI sent, Answered how many requests the
	// user answered.
	Sent, Answered int
	// Sessions go back further than the rest, and say from when. Nil for none.
	Sessions *Sessions
}

// Tally is a name and how often.
type Tally struct {
	Name string
	N    int
}

// Sessions is what was done in sessions. Months are twelve, by when a session
// was used last.
type Sessions struct {
	From            string
	Count, Projects int
	Top             []Tally
	Months          []int
	Latest          time.Time
}
