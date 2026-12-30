package desk

import "slices"

// AI is the program that reads and writes for the user: one of those found on
// the Mac.
type AI struct {
	// On is the ID of the one that gets the next text, Name what it is called;
	// empty when there is none. Model is only for those that need one named.
	On, Name, Model string
	// Chosen: by the user, not taken because it was there.
	Chosen bool
	Found  []FoundAI
}

type FoundAI struct {
	ID, Name string
	// Ready: signed in, or running with a model.
	Ready bool
	// Why it is not ready: signin, key (Lacks names the variable that is not
	// there) or keychain (its login is out of reach). Empty: just not signed in.
	Why, Lacks string
	// Models are those of a server on this Mac.
	Models []string
}

const (
	// UseAI has the one with the ID read and write from now on, with the model
	// in Text.
	UseAI Verb = "ai-set"
	// LookAI looks again for what is there.
	LookAI Verb = "ai-look"
)

// Signs tells whether SignInAI can help this one.
func (x FoundAI) Signs() bool {
	return !x.Ready && x.Why != "key" && (x.ID == "codex" || x.ID == "claude")
}

// Of returns the one with an ID.
func (a *AI) Of(id string) (FoundAI, bool) {
	if a == nil {
		return FoundAI{}, false
	}
	i := slices.IndexFunc(a.Found, func(x FoundAI) bool { return x.ID == id })
	if i < 0 {
		return FoundAI{}, false
	}
	return a.Found[i], true
}
