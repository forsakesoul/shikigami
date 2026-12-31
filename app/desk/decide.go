package desk

import "time"

// Dilemma is what somebody else's session asks the user to decide while that
// person is away. The answer goes out from the user's own account.
type Dilemma struct {
	ID, Who, Name        string
	At                   time.Time
	Question, Background string
	Options              []string
	Best                 int    // the option that is advised
	Otherwise            string // what happens without an answer
	Sides                bool   // on-call and a session both answer in the group Name: who should? Nothing goes out
}
