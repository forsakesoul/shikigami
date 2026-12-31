package desk

import "time"

// Checkup is what was found while shikigami does not answer. What could not be
// found out is left empty: nothing here is a guess.
type Checkup struct {
	// Was is how the last start went: mute, ended, start (it did not even start)
	// or lost (it answered, and went away). Exit goes with ended.
	Was    string
	Exit   int
	Waited time.Duration // how long it was given to answer
	// At is the step that it did not get past: "data", or a chat app.
	At    string
	Found []CheckedItem
	Done  bool // nothing more will be found
}

// CheckedItem is one thing that was looked at. It has no text of another program, no
// name of a person or chat, no account and no path, so that it can be shown to anybody.
type CheckedItem struct {
	What  string // program, data, update, app or ai
	Name  string // the version, the app, or what the AI is called
	State string // ok, running, idle, ready, signin, approval, unclear, mute, none, key, asleep or bad
}

// Mute are the chat apps whose program did not answer either. Lark is not
// among them: it cannot be skipped.
func (c Checkup) Mute() (out []App) {
	for _, f := range c.Found {
		if f.What == "app" && f.State == "mute" && Skippable(App(f.Name)) {
			out = append(out, App(f.Name))
		}
	}
	return out
}

// Skippable are the apps that shikigami can start without.
func Skippable(a App) bool {
	switch a {
	case WeChat, DingTalk, Slack, Telegram, WhatsApp:
		return true
	}
	return false
}
