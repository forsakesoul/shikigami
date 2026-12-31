package desk

import "strconv"

// Notice is a notification the service wants on the screen. The service decides
// what is told, where and how loudly; the app only shows it, and says so.
type Notice struct {
	ID, Title, Text string
	// List: it only goes to Notification Center.
	List  bool
	Sound bool
	// Buttons: it can be agreed to and refused right there.
	Buttons bool
	Group   string
	// Image is a file of Net.Faces.
	Image string
	// Island: it belongs on the island, if there is one now.
	Island bool
}

// Where is what a click on a notification leads to: a page, and there perhaps a
// request. Both are empty when the service has opened something itself.
// Day is one of the daily reports.
type Where struct{ Page, Ask, Day string }

// How a kind of notification comes.
type How string

const (
	OnIsland How = "island" // at the top of the screen, until it is settled
	Banner   How = "banner"
	List     How = "list"
	Never    How = "off"
)

// Notify is what the user chose about notifications.
type Notify struct {
	Decide, Fault, FYI How
	// Steady: the island stays also while nothing waits. An older shikigami does
	// not know it, and it is off there.
	Steady bool
	// Lark: away from the Mac, what cannot wait goes there.
	Lark bool
	// App is the chat app that stands in for Lark, by its name; empty with Lark
	// and where there is none.
	App string
	// From and To are the hours between which it stays quiet; the same twice
	// is never.
	From, To int
	// Allowed: macOS shows them, as far as is known.
	Allowed bool
}

const (
	NoticeOpen Verb = "nt-open"
	NoticeYes  Verb = "nt-yes"
	NoticeNo   Verb = "nt-no"
	// NoticeSet changes the setting ID to Text.
	NoticeSet  Verb = "nt-set"
	NoticeTest Verb = "nt-test"
)

// Set changes one of them, as the service does.
func (n *Notify) Set(what, value string) error {
	hour, err := strconv.Atoi(value)
	switch what {
	case "decide":
		n.Decide = How(value)
	case "fault":
		n.Fault = How(value)
	case "fyi":
		n.FYI = How(value)
	case "lark":
		n.Lark = value == "on"
	case "steady":
		n.Steady = value == "on"
	case "from", "to":
		if err != nil || hour < 0 || hour > 23 {
			return ErrGone
		}
		if what == "from" {
			n.From = hour
		} else {
			n.To = hour
		}
	default:
		return ErrGone
	}
	return nil
}
