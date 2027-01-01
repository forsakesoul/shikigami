package desk

import "time"

// Login is where a session wants to sign in, and with which login of the user's
// password manager. Name is the login's, masked; nothing secret is in it.
type Login struct {
	Host    string `json:"host"`
	Frame   string `json:"frame,omitempty"` // the form is on a page of this host
	Manager string `json:"manager"`
	Item    string `json:"item"`
	Name    string `json:"name"`
}

// LoginAsk is the request for it.
type LoginAsk struct {
	Login
	Project string
	Why     string // in the session's words
	// Guarded: money or passwords. A yes holds for one time.
	Guarded bool
	// Here: it can be agreed to in this window, that of the Mac itself.
	Here bool
}

// Grant is the user's yes to signing in, for every session in one project: at
// one site, or without one at all but those with money or passwords. Like a Pass
// it is given in the window of the app alone, and the app keeps it.
type Grant struct {
	ID      string    `json:"id"`
	Project string    `json:"project"`
	Site    *Login    `json:"site,omitempty"`
	At      time.Time `json:"at"`
	Until   time.Time `json:"until,omitzero"`
	Last    time.Time `json:"last,omitzero"`
}

// grantIdle is how long one without an end holds when nobody uses it.
const grantIdle = 90 * 24 * time.Hour

func (g Grant) Key() string { return g.ID }

func (g Grant) Holds(now time.Time) bool {
	if !g.Until.IsZero() {
		return g.Until.After(now)
	}
	from := g.At
	if g.Last.After(from) {
		from = g.Last
	}
	return now.Sub(from) < grantIdle
}

// For how long, or how much, a yes to signing in holds.
const (
	SiteOnce    = "once"
	SiteToday   = "today"
	SiteAlways  = "always"
	SiteProject = "project"
)

// AgreeSite gives a Grant; see Service.Enter.
const AgreeSite Verb = "st-give"
