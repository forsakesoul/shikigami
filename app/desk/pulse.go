package desk

import "time"

// Pulse is what on-call does just now, for the top of the screen.
type Pulse struct {
	// Writing are the chats that an answer is being written for, the newest first.
	Writing []Peer
	// Replied are the chats that an answer went to today, the newest first and
	// each once.
	Replied []Went
	// Today is how many answers went out since midnight.
	Today int
	// Busy is how many sessions work.
	Busy int
}

type Peer struct {
	App  App
	Name string
}

type Went struct {
	Peer
	At time.Time
}
