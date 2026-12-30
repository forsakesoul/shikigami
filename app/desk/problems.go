package desk

import "time"

// Who sends the problems that sessions noted.
const (
	ProblemsAsk   = "ask"   // the user, after looking
	ProblemsAuto  = "auto"  // clean ones go out by themselves
	ProblemsLocal = "local" // nobody
)

// Problems is what shikigami's own drafts for its public list of issues say.
// Mode is empty while that is not known, also with a shikigami that has none.
type Problems struct {
	Mode   string
	Drafts []Problem
	// Open are pages where the user sends one by hand, for want of GitHub's
	// program. Failed is how many may not have arrived.
	Open   []string
	Failed int
}

// Problem is one of them, as it would be public.
type Problem struct {
	ID, Title, Body string
	At              time.Time
	Times           int
	// URL is where it was reported, and Fixed the version that repairs it.
	URL, Fixed string
	// Same is the issue that it is added to; 0 opens a new one.
	Same int
	// Private: something in it may be nobody else's business.
	Private bool
	// Opened: its page was opened to be sent by hand.
	Opened bool
}

// Waits tells whether the user has still to send it.
func (p Problem) Waits() bool { return p.URL == "" && p.Fixed == "" && !p.Opened }

// Waiting are those the user has still to send.
func (p Problems) Waiting() []Problem {
	var out []Problem
	for _, x := range p.Drafts {
		if x.Waits() {
			out = append(out, x)
		}
	}
	return out
}
