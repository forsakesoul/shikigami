package desk

// Receive is what reads the chat apps for the sessions that wait there, X, and
// the hooks in Claude Code and Codex.
type Receive struct {
	Apps  []Receiver
	X     *Posts
	Hooks []Hook
	// Busy and Failed are the app that is being changed, or could not be.
	Busy, Failed string
}

// Receiver is one app. Auto says whether it starts at login: on, off, or stale
// when that starts another copy. Every is how many seconds lie between two
// looks, 0 while nothing looks.
type Receiver struct {
	App   App
	Auto  string
	Every int
}

// Posts is X. Without a Browser it was never turned on. Comments: public
// replies may be sent. Stopped is why it ended by itself.
type Posts struct {
	On       bool
	Browser  string
	Comments bool
	Stopped  string
}

// Hook tells a session of Host, claude or codex, to wait for the answer after
// it wrote in Lark.
type Hook struct {
	Host string
	On   bool
}

const (
	// ReceiveAuto has an app, the ID, read from login on: Text is on or off.
	ReceiveAuto Verb = "in-auto"
	// ReceiveHook is for the Host in the ID, and Text on or off.
	ReceiveHook Verb = "in-hook"
	// ReceiveX is for the ID x or comments, and Text on or off.
	ReceiveX Verb = "in-x"
)
