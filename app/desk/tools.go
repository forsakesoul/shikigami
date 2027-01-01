package desk

// Toolbox is what else the user's AI could do, with the programs of the use
// family. Which there are and what is said of each comes from their manager.
type Toolbox struct {
	// Asked: the list was asked for since shikigami started.
	Asked, Looking bool
	// Trouble is what did not work: "list", or the Doing of a Job.
	Trouble *ToolTrouble
	Job     *ToolJob
	Groups  []ToolGroup
	Items   []Tool
	Tried   *Tried
	// Short is the tools that are too old for something in Shikigami.
	Short []ShortTool
	// Copies is the tools that are new while what the AI reads about them is
	// not: an update left it alone, as somebody seems to have changed it.
	Copies []ToolCopies
}

// ToolCopies says so about one tool, in Text.
type ToolCopies struct{ ID, Text string }

// ShortTool is too old for the features For. Text says so to the user, and
// what comes next; Why is soon, off, unreleased, failed or busy.
type ShortTool struct {
	ID, Have, Least, Why, Text string
	For                        []string
}

type ToolTrouble struct {
	What, ID string
	Said     string // what use said went wrong, if anything
}

// ToolJob is what is being done: install, upgrade, remove or open.
type ToolJob struct {
	ID, Doing string
	Waits     bool // for another install to end
}

// ToolGroup with the ID "start" has the one to begin with, "more" the rest.
type ToolGroup struct{ ID, Title string }

// ToolState is how far a tool is. Installed is not usable.
type ToolState string

const (
	ToolNone    ToolState = "none"
	ToolLooking ToolState = "looking"
	ToolReady   ToolState = "ready"
	ToolStep    ToolState = "step" // Step says what is missing
	ToolUnclear ToolState = "unclear"
)

type Tool struct {
	ID, Group, Title, Line, Icon string
	Colors                       []string // upper left to lower right
	Needs                        string
	Sees, Asks                   []string
	// Installs is what comes with it: command, skill, extension, app,
	// service or phone-app.
	Installs []string
	State    ToolState
	Step     string
	// Version is the one here, Latest the one there is.
	Version, Latest, Source string
	Behind                  bool
	Sensitive               bool // it gets to see passwords, chats or the like
	Unsupported             bool // on this computer
	Personal                bool // not for commercial use
	// Open is a vault that gives a password to any program while unlocked.
	Open bool
	// Uses is what of Shikigami depends on it: douyin, mail, wechat, sessions.
	Uses []string
	// Page is nil until it was read; most of it may be empty.
	Page *ToolPage
}

type ToolPage struct {
	Compare *Comparison
	Tries   []Try
	// Film is the path of a short clip on this Mac.
	Film string
}

// Comparison has a column for the tool and one for each of Others.
type Comparison struct {
	Others []string
	Rows   []struct {
		Ask, Us string
		Them    []string // empty where nobody compared it
	}
	// Instead says when something else does better.
	Instead, Evidence, URL string
}

type Try struct{ Say, Why string }

// Tried is what the AI was asked to do with a tool: starts, works, done or
// failed.
type Tried struct{ ID, Say, State, Text, Session string }

const (
	ToolsList   Verb = "tl-list"
	ToolLook    Verb = "tl-look"
	ToolAdd     Verb = "tl-install"
	ToolUpgrade Verb = "tl-upgrade"
	// ToolCopy replaces what the AI reads about a tool, where an update left
	// it alone.
	ToolCopy   Verb = "tl-copy"
	ToolRemove Verb = "tl-remove"
	ToolFix    Verb = "tl-fix"
	ToolGuard  Verb = "tl-guard" // makes the password vault ask first
	ToolTry    Verb = "tl-try"   // Text is the number of the Try
	ToolEnd    Verb = "tl-end"   // puts Tried away
	ToolCalm   Verb = "tl-calm"
)
