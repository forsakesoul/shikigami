package desk

// FolksAsk looks for people. Circle is empty for all, or Work or Life; From is
// how many are there already.
type FolksAsk struct {
	Query  string
	Circle Circle
	From   int
}

// Folks is a page of them, and how many there are in all. Of what is noted
// each has only the names and what they are.
type Folks struct {
	Often  int // The desktop threshold, absent on older Macs.
	People []Known
	Total  int
}

// Card is what a phone gets to see about somebody. More: other things are only
// on the Mac.
type Card struct {
	Person Known
	More   bool
}
