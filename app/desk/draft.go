package desk

import (
	"encoding/json"
	"time"
)

// Draft is one sentence of the user's as it was understood, before it is kept.
type Draft struct {
	Title string
	When
	// Doubt is why it cannot be kept as it is: the names are those of words.Draft.
	Doubt string
	// Other is the same hour in the other half of the day, where the sentence
	// leaves that open; zero where it does not.
	Other time.Time
	// Remind: the sentence asks to be told at that time.
	Remind bool
}

// Kept is what DateNew takes: what the user saw when they saved it.
func (x Draft) Kept(remind bool) string {
	out := map[string]any{"title": x.Title, "remind": remind && !x.At.IsZero()}
	if x.At.IsZero() {
		out["day"] = x.Day
	} else {
		out["at"] = x.At
	}
	b, _ := json.Marshal(out)
	return string(b)
}
