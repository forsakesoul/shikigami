package desk

import "time"

// Away is the user's own leave: the one that is set, or, for a while, what
// happened in the last one.
type Away struct {
	On    bool
	Days  string   // as the service writes them
	Rules []string // who decides what meanwhile
	// From and To are the first and the last day, as 2006-01-02, Mark whether
	// the messages say that the user is on leave, and Plan the Rules to change
	// them by. Empty when shikigami is too old to say.
	From, To string
	Mark     bool
	Plan     []AwayRule
	// Opens is how a message that is sent now begins, "-" when it has no mark,
	// and Plain for how many people and chats the user wants none. Opens is
	// empty when shikigami is too old to say, and on a phone.
	Opens string
	Plain int
	// Decided is what others decided for the user, Did what the sessions did by
	// themselves. Both only once it is over.
	Decided []Settled
	Did     []Deed
}

// AwayRule is who decides during a leave: in the group or for the project ID,
// or everywhere. With nobody it waits for the user.
type AwayRule struct {
	Scope, ID, Name string // Scope as in Delegate
	People          []Decider
	Grave           bool // they decide high-risk matters too
}

// AwayPlan is what the user chose, as the service reads it.
type AwayPlan struct {
	From string `json:"from"`
	To   string `json:"to"`
	Mark bool   `json:"mark"`
	// Wait: everything waits for the user, and there are no Rules.
	Wait  bool        `json:"wait,omitempty"`
	Rules []AwayNamed `json:"rules,omitempty"`
}

// AwayNamed is an AwayRule with the IDs of the people.
type AwayNamed struct {
	Scope  string   `json:"scope"`
	ID     string   `json:"id,omitempty"`
	People []string `json:"people"`
	Grave  bool     `json:"grave,omitempty"`
}

// AwayWith are the groups and projects that somebody can be named for.
type AwayWith struct{ Groups, Projects []Spot }

// Spot is one of them.
type Spot struct{ ID, Name string }

// Absence is the leave of a colleague. ID is the key of the person.
type Absence struct {
	ID, Name       string
	App            App
	From, To, Back string // days; Back is the first working day
	Why            string
	Waits          int // what is kept for them until then
}

const (
	// SetAway sets or changes the user's own leave. Text is an AwayPlan. It asks
	// first, with all of it in Detail.
	SetAway Verb = "leave-set"
	// MarkAway switches the words about it in front of messages, Text is on or
	// off. StartAway makes today the first day of one that has not begun.
	MarkAway  Verb = "lv-mark"
	StartAway Verb = "lv-now"
	// NoteAbsence has the person as ID and the first and the last day in Text,
	// EndAbsence says that they are back.
	NoteAbsence Verb = "lv-note"
	EndAbsence  Verb = "lv-off"
)

// Settled is a request that somebody else answered for the user.
type Settled struct {
	ID, Text, Who string
	At            time.Time
	Answer        string    // yes, no or words
	Said          string    // what they wrote
	Begun         bool      // the session said that it started
	Change        bool      // the user can still make it a no
	Unasked       bool      // they said it by themselves: Said has their words, and Undo how to take it back
	Done          time.Time // when the session said that it was done, zero before
	Result        string    // what came of it, in its words
	Undo, Met     string    // Met is their condition and how the session saw to it
}

// Deed is a step that a session noted, with how to take it back.
type Deed struct {
	Text, Undo, By string
	At             time.Time
}
