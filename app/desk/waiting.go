package desk

import "time"

// Wait is a chat in which somebody waits for the user's answer.
type Wait struct {
	ID      string
	App     App
	Account string
	Scope   Scope
	Name    string
	Peer    string // the key of the other one in a direct chat, as in Chat.Who
	Who     string // in a group: who wrote it
	Text    string
	Type    string    // what it is when there is no text, such as image
	At      time.Time // of the last message
	From    time.Time // since when they wait
	// Idle says why no answer is needed: thanks, seen or dropped. Empty while
	// one is.
	Idle string
	// Shut: the user keeps the AI out of this chat, so it writes nothing there.
	Shut bool
	// Given is the session that got what they wrote, if one did.
	Given *Given
	// Answer is what the user is about to answer there, if they began to.
	Answer *Answer
	// Moment is set when it is no chat but a comment on a post of the user in
	// WeChat Moments.
	Moment *Remark
}

// Remark is the post that somebody commented on.
type Remark struct {
	Post string // empty when it is not known
	// Mine: it answers a comment of the user.
	Mine bool
	// Send: an answer can go out from here. Else the user copies it.
	Send bool
}

// Given is a session that got a message, as far as that can be seen.
type Given struct {
	Name string // empty when it has none that says anything
	At   time.Time
	// State is working, idle, closed, unsure (nobody knows whether the message
	// arrived there) or empty when it cannot be told.
	State string
	// Session is its address, when its tab can be shown.
	Session string
}

// Answer is a draft that the user asked for.
type Answer struct {
	ID string
	// State is writing, draft, sending (it can be taken back) or out.
	State string
	Text  string
	// Why is what the AI needs to know when it wrote nothing. Trouble says what
	// went wrong.
	Why, Trouble string
}
