package desk

import "time"

// Round is what the AI found when it went through the mail. It only does so
// when the user presses the button.
type Round struct {
	// Joins: a mailbox can be connected from here. Boxes are those that are.
	Joins bool
	Boxes []string

	// Days is how far back it reads.
	Days int
	// Trouble is why there is no result: the names are those of words.Round.
	Trouble string
	// Said is what the program behind it said, for "tool".
	Said        string
	Running     bool
	Done, Total int

	// Last is when the last one ended; zero before the first. Stopped: by the
	// user. More: there were more mails than one takes.
	Last           time.Time
	Read, Withheld int
	More, Stopped  bool
	// Unread are the mailboxes that could not be read.
	Unread []string
	Items  []Finding
	// Work: sessions can be opened on this Mac.
	Work bool
	// Open is the mail the user looks at.
	Open *struct{ ID, Text string }
}

// Finding is a mail that needs the user. Subject, Who and Draft hold words of
// strangers.
type Finding struct {
	ID, Who, Address, Subject, Account string
	At                                 time.Time
	// Kind is reply, due or missed.
	Kind      string
	What, Why string
	// Due is a day as 2006-01-02, or empty.
	Due   string
	Draft string
	// Withheld: it holds a password or code, so the AI saw only its subject.
	Withheld bool
	// Gmail: it can be shown there. CanNote: its deadline can go into the
	// reminders, and Noted: it did.
	Gmail, CanNote, Noted bool
	// Group is the matter it belongs to with others, as the AI sorted them.
	Group, GroupName string
	// Working: a session was opened for it.
	Working bool
}

const (
	MailRound   Verb = "ml-round"
	MailStop    Verb = "ml-stop"
	MailDismiss Verb = "ml-dismiss"
	MailOpen    Verb = "ml-open"
	MailShut    Verb = "ml-shut"
	MailGmail   Verb = "ml-gmail"
	MailNote    Verb = "ml-note"
	// MailCalm puts away the notice about what was in the way.
	MailCalm Verb = "ml-calm"
	// MailCut takes a mailbox out of mail-use. Its ID is the address.
	MailCut Verb = "ml-cut"
	// MailWork opens one session for all the mails named, their IDs joined by
	// commas, or goes to the one that has them.
	MailWork Verb = "ml-work"
)
