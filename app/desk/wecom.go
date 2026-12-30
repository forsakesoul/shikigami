package desk

import "time"

// WeCom is not one of Apps: nobody is answered there. What it passes on to
// WeChat is shown with a drafted reply, and the user sends that themselves.
const WeCom App = "wecom"

// Relay is what WeCom passed on, and how that stands.
type Relay struct {
	// Installed: the tool that reads WeChat is there.
	Installed, On bool
	Looked        time.Time
	// Found is "none" when nothing was ever passed on, "reminder" when it was
	// without the text, "some", or empty when nobody looked yet.
	Found string
	// Trouble is why the last look came to nothing.
	Trouble string
	Groups  []RelayGroup
	Items   []RelayItem
}

// RelayGroup is a group that drafts can be written for.
type RelayGroup struct {
	ID, Name string
	On       bool
	Unsure   bool // it cannot be told whether it is a group
}

// RelayItem is a chat with messages that may want an answer.
type RelayItem struct {
	ID, Name       string
	Group          bool
	At             time.Time
	More, Drafting bool
	// Draft is the reply, and Marked the same as it should leave: with the
	// mark for AI where that is on.
	Draft, Marked string
	Why           string // no draft: run, checks, quiet, unread, who, or a trouble of the AI
	Copied        bool
	Lines         []RelayLine
}

type RelayLine struct {
	ID, From, Text string
	Kind           string // what it is, if not a text
	At             time.Time
}

const (
	RelayOn      Verb = "wc-on"
	RelayOff     Verb = "wc-off"
	RelayLook    Verb = "wc-look"
	RelayCover   Verb = "wc-cover"
	RelayUncover Verb = "wc-uncover"
	RelayTake    Verb = "wc-take" // the reply is in the clipboard: shows WeCom
	RelayAgain   Verb = "wc-again"
	RelayDone    Verb = "wc-done"
)
