package desk

// Voice is the Skill of the user's that says how drafted replies sound.
type Voice struct {
	// On: one is chosen. Name and Path are its, also when State says that it
	// cannot be used now.
	On         bool
	Name, Path string
	// State is "ok", "off", or why the default holds: "missing", "file", "big",
	// "empty", "binary" or "unreadable".
	State string
	// Cut: a draft gets only its beginning.
	Cut   bool
	Found []FoundVoice
}

// FoundVoice is a Skill that can be chosen.
type FoundVoice struct{ ID, Name, Path string }

const (
	// UseVoice takes the Skill with the ID.
	UseVoice Verb = "vo-set"
	// DropVoice goes back to the default.
	DropVoice Verb = "vo-off"
)
