package desk

import "encoding/json"

// Greet is one of several answers at once.
type Greet struct {
	ID   string `json:"id"`
	App  App    `json:"app"`
	Text string `json:"text,omitempty"`
}

// GreetList is the Text of an action about several.
func GreetList(list []Greet) string {
	b, _ := json.Marshal(list)
	return string(b)
}
