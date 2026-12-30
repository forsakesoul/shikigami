package desk

// Extras is what is recommended with Shikigami and was not on this Mac.
type Extras struct {
	Looked, Busy bool
	Items        []Extra
}

// Extra is one program. State is missing, waits, works, here or failed.
type Extra struct {
	ID, Title, Line, Note, Link string
	// Next is what comes once it is installed.
	Next  string
	State string
	// Fault says what went wrong: download, check or failed.
	Fault string
	// MB is about how much is downloaded, Percent how much of it is there.
	MB, Percent int
	// On is ticked unless the user takes the tick away.
	On bool
	// Best is the one recommended above all, Declined that the user does not
	// want to hear of it again.
	Best, Declined bool
}

const (
	// LookExtras looks for what is on this Mac by now.
	LookExtras Verb = "rc-look"
	// GetExtras installs those whose IDs are in Text, with a space between.
	GetExtras Verb = "rc-install"
	// NoRex has Rex not brought up again, OpenRex opens it and waits until it
	// is there.
	NoRex   Verb = "rc-no"
	OpenRex Verb = "rc-open"
	// SignInAI signs in to the AI with the ID, in Terminal.
	SignInAI Verb = "ai-login"
)
