package desk

import "time"

// Delegate is people who decide for the user, in one group, for one project or
// everywhere. One that a session only suggested has From.
type Delegate struct {
	ID    string
	Scope string // group, project or all
	Name  string // of the group or project
	// App is where they are asked; empty for Lark.
	App App
	// Direct: the group is the direct chat with the person Name.
	Direct bool
	People []Decider
	// Grave: also what cannot be undone, production, money and access.
	Grave bool
	From  string // the session that suggests it
	// By is the session that suggested it before the user agreed, and At when
	// that was. Empty where it was not noted.
	By string
	At time.Time
}

// Decider is one of them; the first is asked first.
type Decider struct{ ID, Name string }
