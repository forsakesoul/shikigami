// Package planner writes the plans that on-call keeps into the user's own
// Calendar and Reminders, each into a list of its own, and reads what else is
// in Calendar for the page of dates. It is a native module:
// swift/ implements it with EventKit.
package planner

import (
	"context"
	"time"

	"github.com/egoist/mygo/native"
)

// Planner is Calendar and Reminders on this Mac. It touches nothing but what
// it wrote itself.
//
//mygo:native
type Planner interface {
	// Access says whether the user lets the app write, without asking them.
	Access() (Access, error)
	// Ask has macOS ask the user, for Calendar and then for Reminders.
	Ask(ctx context.Context) (Access, error)
	// Put adds an entry, or changes the one that Old describes, and returns the
	// name to find it by. ErrHands: the user changed or removed that one.
	Put(ctx context.Context, e Entry) (string, error)
	// Remove takes an entry out again. One that is gone already is no error.
	Remove(ctx context.Context, e Entry) error
	// Still looks at the meeting that Old describes before it moves to another
	// calendar. ErrHands: it is gone, or anything about it is not as it was
	// written, its length, note and alerts included.
	Still(ctx context.Context, e Entry) error
	// Take takes it out once it has moved, if it is still so. One that is gone
	// is no error: an earlier Take was cut off before it could say so.
	Take(ctx context.Context, e Entry) error
}

// Diary reads what the user has in Calendar, and changes nothing there. It
// needs no Reminders.
//
//mygo:native
type Diary interface {
	// Access says whether macOS lets the app read it, without asking the user.
	Access() (Access, error)
	// Ask has macOS ask the user.
	Ask(ctx context.Context) (Access, error)
	// Read is what stands between two times, without what Planner wrote, what
	// was cancelled or declined, and birthdays.
	Read(ctx context.Context, from, to time.Time) ([]Event, error)
}

// Event is an entry of the user's. One of whole days has Day and Last, both as
// 2006-01-02.
type Event struct {
	Title, Where string
	// By is who invited the user; empty for their own.
	By        string
	From, To  time.Time
	Day, Last string
}

// Permits is what macOS lets the app do, with the calendar and beyond it.
//
//mygo:native
type Permits interface {
	// Look says how each stands, without asking the user.
	Look(ctx context.Context) (Standing, error)
	// AskNotices has macOS ask whether the app may show notifications.
	AskNotices(ctx context.Context) error
	// AskTerminals has it ask about each terminal that runs.
	AskTerminals(ctx context.Context) error
}

// Standing is how each of them stands. Terminals is whether the app may switch
// tabs in Terminal, iTerm and Ghostty: Idle while none of them runs, as macOS
// only tells of those that do.
type Standing struct {
	Calendar, Reminders, Notices, Terminals Access
}

type Access string

const (
	Granted Access = "granted"
	Unasked Access = "unasked"
	Denied  Access = "denied"
	Idle    Access = "idle"
)

// Entry is a meeting, with Start, or a thing due on a day, with Day as
// 2006-01-02.
type Entry struct {
	// List is the calendar and the list of reminders it goes into.
	List  string
	Title string
	Note  string
	Start time.Time
	Day   string
	// Old is how it was written the last time; nil if it never was.
	Old *Written
}

// Written is an entry as it stands in the calendar, unless the user changed it.
type Written struct {
	Ref   string
	Title string
	Start time.Time
	Day   string
}

var (
	ErrHands  = native.NewError("hands")
	ErrDenied = native.NewError("denied")
)
