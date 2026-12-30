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
	// Answer is what the user is about to answer there, if they began to.
	Answer *Answer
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
