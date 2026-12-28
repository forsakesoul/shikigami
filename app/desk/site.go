package desk

import "time"

// Site is a site where the user's own accounts are looked after, in their own
// Chrome: Douyin. Another one of its kind fits in the same shape.
type Site struct {
	// Installed: the tool that reaches Chrome is there.
	Installed bool
	// Free is when the site may be looked at again, for any account; zero: now.
	Free time.Time
	// Asked: Browsers was looked up. Unlisted: it could not be.
	Asked, Unlisted bool
	Browsers        []Browser
	// Adding is nil unless somebody is signing in to add an account.
	Adding   *SignIn
	Accounts []Account
	Comments []Comment
	// Today is nil when shikigami is too old to say, or nothing was read.
	Today *Fanfare
}

// Fanfare is how it is with those who comment, in numbers.
type Fanfare struct {
	Waiting, Own                int // comments not answered, and those worth the user's own words
	Fresh, Regular, Back, Quiet int // people
	Topics                      []Topic
}

// Topic is what several people write about.
type Topic struct {
	Text string
	N    int
}

// Browser is a user of Chrome.
type Browser struct {
	ID, Name             string
	Connected, Extension bool
	Used                 string // the account that is there already
}

type SignIn struct {
	ID, Name string // of the Chrome user
	Checking bool
	Trouble  string
}

type Account struct {
	ID, Name, Handle string
	Chrome, Browser  string // the Chrome user's name and ID
	On, Looking      bool
	Read, Next       time.Time
	// Trouble is why the last look came to nothing; Stopped: and there will
	// be no other until the user turns it on again.
	Trouble string
	Stopped bool
	Open    int  // comments that wait
	More    bool // the next look finds more
}

// Where a comment stands.
const (
	CommentOpen    = "open"
	CommentSending = "sending"
	CommentSent    = "sent"
	CommentUnsure  = "unknown" // nobody knows whether the reply went out
)

// Comment is what somebody wrote below a work of an account.
type Comment struct {
	ID, Account       string
	Title, From, Text string
	At                time.Time
	State             string
	Drafting          bool
	Draft             string
	Why               string // no draft: run, checks or quiet
	Reply             string // what was sent, or is
	Trouble           string // why it was not
	// Reason is why the user should answer this one themselves: regular or
	// back; Times is how often they commented. Watch is distress, double,
	// abuse or ad.
	Reason, Watch string
	Times         int
}

const (
	ToolInstall    Verb = "dy-install"
	BrowserList    Verb = "dy-list"
	BrowserConnect Verb = "dy-connect"
	SignInOpen     Verb = "dy-signin"
	SignInCheck    Verb = "dy-check"
	SignInCancel   Verb = "dy-cancel"
	AccountLook    Verb = "dy-look"
	AccountOn      Verb = "dy-on"
	AccountOff     Verb = "dy-off"
	AccountRemove  Verb = "dy-remove"
	AccountOpen    Verb = "dy-open"
	CommentReply   Verb = "dy-send"
	CommentDismiss Verb = "dy-dismiss"
	CommentVisit   Verb = "dy-visit"
)
