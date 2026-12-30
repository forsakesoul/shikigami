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
}
