package desk

import "time"

// FrontBot is the bot of the front desk. It is not one of Apps: it stands beside
// the user's own account and is connected alone.
const FrontBot App = "telegram-bot"

// Front is the front desk of groups: strangers ask, an AI drafts, and the user
// sends.
type Front struct {
	Connected bool
	Bot       string // as people write it, with the @
	Paused    bool
	Looked    time.Time
	// Trouble is why nothing comes in: key, taken, line, slow.
	Trouble string
	Missed  bool // nobody listened for longer than the app keeps messages
	// Used are the drafts of today, and Cap is how many there may be.
	Used, Cap int
	Caps      []int
	// Level is what goes out without a click: me, common or all.
	Level string
	// Files are what the AI answers from, and Repo a public one on GitHub.
	Files  []FrontFile
	Repo   string
	Groups []FrontGroup
	Items  []FrontItem
	// Direct: issues are opened without a click. Fixer is the session that
	// repairs, one of Sessions or one that is closed now.
	Direct   bool
	Fixer    string
	Sessions []FrontSession
	SignedIn bool // GitHub's own program is there and signed in
	Cases    []FrontCase
}

type FrontSession struct{ ID, Name string }

// FrontCase is a problem to pass on as an issue.
type FrontCase struct {
	ID, From    string
	At          time.Time
	State       string // draft, opening, unsure, open, closed or fixed
	Title, Text string
	// Number is of the issue, and Same the title of one that is about the same.
	Number                      int
	Same                        string
	Looked, Failed, Auto, Asked bool
	Tag                         string // the release that has the repair
	URL, Web                    string
}

// FrontFile is a file of the user's to answer from.
type FrontFile struct {
	Path string
	Gone bool
}

// FrontGroup is a group that the bot is in.
type FrontGroup struct {
	ID, Name string
	On       bool
	All      bool // the bot is an admin there, so mentions reach it
}

// FrontItem is what somebody asked, and what became of it.
type FrontItem struct {
	ID, Group, From string
	At              time.Time
	More, Drafting  bool
	// State is open, sending, sent, unsure or back.
	State string
	// Draft is the reply, and Marked the same as it leaves: with the mark for AI
	// where that is on.
	Draft, Marked string
	Why           string // no draft: quiet, owner, checks, run, send, person, group, day, or a trouble of the AI
	Said          string // what went out
	SaidAt        time.Time
	Back          bool     // it can still be taken back
	Basis         []string // what the draft rests on
	Auto          bool     // it went out without a click
	Fix           bool     // it tells somebody that their problem is fixed
	Lines         []RelayLine
}

const (
	FrontPause   Verb = "fd-pause"
	FrontResume  Verb = "fd-resume"
	FrontCover   Verb = "fd-cover"
	FrontUncover Verb = "fd-uncover"
	FrontCap     Verb = "fd-cap"
	FrontLevel   Verb = "fd-level"
	FrontFileAdd Verb = "fd-file"
	FrontFileOff Verb = "fd-unfile"
	FrontRepo    Verb = "fd-repo"
	FrontIssue   Verb = "fd-issue"
	FrontNoIssue Verb = "fd-noissue"
	FrontDirect  Verb = "fd-direct"
	FrontFixer   Verb = "fd-fixer"
	FrontAgain   Verb = "fd-again"
	FrontDone    Verb = "fd-done"
	FrontSend    Verb = "fd-send"
	FrontBack    Verb = "fd-back"
)
