package desk

import "time"

// Todos are what others want the user to do, found in their mails. What the
// sessions want decided is an Ask and no to-do.
type Todos struct {
	// Level is "auto", "list" or "off".
	Level string
	// Stuck: the last looks did not work.
	Stuck  bool
	Looked time.Time
	// Reminders is how the way to Apple Reminders stands: "ok", or why nothing
	// gets there, by the names of words.Todos. Empty where there is nothing to
	// say, and List is the name of the list there.
	Reminders, List string
	Items           []Todo
	// Open is the mail the user looks at.
	Open *struct{ ID, Text string }
}

// Todo is one of them. Title, Who and Where hold words of others.
type Todo struct {
	ID, Title, Who, Where string
	// Due is a day, as 2006-01-02, or empty.
	Due  string
	At   time.Time
	Done bool
	// Held is why it is only listed, empty once it is noted. Wants are "money",
	// "link" and "data".
	Held  string
	Wants []string
	// Source is where it is from: mail, or heard for what somebody promised
	// through others.
	Source string
	// CanOpen: the mail can be shown. Seems: it looks done, and the user changed
	// it, so they tick it off.
	CanOpen, Seems bool
	// Ended is set once it is done. By is "reply", "said" or "user".
	Ended *struct {
		By  string
		At  time.Time
		Why string
	}
}

const (
	// TodoLevel has Text "auto", "list" or "off".
	TodoLevel  Verb = "td-level"
	TodoKeep   Verb = "td-keep"
	TodoDone   Verb = "td-done"
	TodoUndone Verb = "td-undone"
	TodoDrop   Verb = "td-drop"
	TodoOpen   Verb = "td-open"
	TodoShut   Verb = "td-shut"
	// TodoAllow has macOS ask for access to Reminders.
	TodoAllow Verb = "td-allow"
)
