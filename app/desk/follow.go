package desk

import "time"

// Follow is something to ask somebody at a time, in any chat app. The user said
// so once, and the service does it by itself.
type Follow struct {
	ID    string
	App   App
	Chat  string
	Name  string
	Scope Scope
	// Who is the key of the person, as in Net; empty for a group.
	Who string
	// What is what to ask, in the user's words, and Text what was sent.
	What, Text string
	// State is set, drafting, ask (waits for the user), ready, sending, waiting
	// (for an answer) or done.
	State string
	// Halted: nothing goes out until on-call goes on.
	Halted bool
	// Due is when, or when it was asked. Before is the time it had until they
	// went on leave, and Then the next one while the last waits for an answer.
	Due, Before, Then, Asked, Ended time.Time
	// Every is the days and the hour of a repeating one, in words.
	Every string
	// CanSkip: the next time can be left out.
	CanSkip bool
	// From is the name of the session that noted it.
	From string
	// Result is how it ended, in words, and Why what that is taken from.
	Result, Why string
	// Times are some to offer instead: "2006-01-02 15:04", or "15:04" for every
	// day of a repeating one.
	Times []string
}

const (
	// FollowMove has the time in Text, one of Times or the user's own words.
	FollowMove   Verb = "fu-move"
	FollowSkip   Verb = "fu-skip"
	FollowCancel Verb = "fu-cancel"
)

// Unclear says what of the user's words was not understood.
type Unclear struct{ Say string }

func (e *Unclear) Error() string { return "unclear: " + e.Say }
