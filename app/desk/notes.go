package desk

import "time"

// Notes are those that the user's AI keeps with memory-use.
type Notes struct {
	// State is looking, none, local or synced; old when memory-use is too old
	// to say.
	State string
	// Doing is what goes on: apple, install, update, start, gh, login, repos,
	// create, connect or sync. Code is what the user types in on GitHub's page.
	Doing, Code string
	Trouble     *NotesTrouble
	// Picking: the user chooses one of Repos.
	Picking bool
	Repos   []NotesRepo
	Dir     string
	// Repo is where they are synced to, Problem why that does not work, and
	// Waiting how many are not there yet.
	Repo, Problem  string
	Count, Waiting int
	Last           time.Time
}

// NotesTrouble is what did not work, as in Doing. Why is public, secret, login,
// offline, download, or empty.
type NotesTrouble struct{ What, Why string }

type NotesRepo struct {
	Name  string
	Empty bool
}

const (
	NotesLook    Verb = "me-look"
	NotesStart   Verb = "me-start"
	NotesUpdate  Verb = "me-update"
	NotesOpen    Verb = "me-open"
	NotesSync    Verb = "me-sync"
	NotesRepos   Verb = "me-hub"
	NotesNew     Verb = "me-new"
	NotesConnect Verb = "me-connect" // Text is the repository
	NotesStop    Verb = "me-stop"
	NotesCalm    Verb = "me-calm" // puts the trouble and the choice away
)
