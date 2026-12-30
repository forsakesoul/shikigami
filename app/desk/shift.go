package desk

import (
	"context"
	"encoding/json"
	"errors"
	"time"
)

// ShiftStep is one of those by which on-call for an account goes from one Mac to
// another. Each can be sent twice, and also from the app on the other Mac.
type ShiftStep struct {
	// Do is give (stop, and say what was looked after), take (begin with that),
	// void (never begin under this ID), back (go on after give), done (the other
	// one has begun) or alone (begin here with Shift.Scope, whatever the other
	// one does).
	Do    string          `json:"step"`
	App   App             `json:"app"`
	Who   string          `json:"who"`
	ID    string          `json:"shift"`
	To    *Mac            `json:"to,omitempty"`
	Cover json.RawMessage `json:"cover,omitempty"`
}

// ShiftDone is what came of it.
type ShiftDone struct {
	Busy    bool            // give: an answer is still on its way out
	Cover   json.RawMessage // give: what take needs
	Missing []string        // take, alone: chats that are not on that Mac
	Took    bool            // void: it has begun already
}

var (
	// ErrKept: it did not move, and the first Mac goes on.
	ErrKept = errors.New("on-call stays where it was")
	// ErrHalfway: the first Mac stopped, and nobody knows whether the other one
	// began. Nothing is started then: late is better than twice.
	ErrHalfway = errors.New("on-call is on its way")
)

// ShiftWithin is how long it may take. The service counts on it: see
// UNDER_WAY_MS in shift.ts.
const ShiftWithin = 3 * time.Minute

var (
	shiftAgain = time.Second
	stepWithin = 45 * time.Second
)

// MoveShift moves on-call for one account. The second Mac begins only after the
// first has stopped and nothing is on its way out there any more. If the second
// does not begin, it is told never to, and only then does the first go on. It
// returns the names of the chats that the second Mac does not have.
func MoveShift(ctx context.Context, from, to Service, s ShiftStep) ([]string, error) {
	ctx, cancel := context.WithTimeout(ctx, ShiftWithin)
	defer cancel()
	step := func(ctx context.Context, on Service, do string, cover json.RawMessage) (ShiftDone, error) {
		ctx, cancel := context.WithTimeout(ctx, stepWithin)
		defer cancel()
		x := s
		if x.Do, x.Cover = do, cover; do != "give" {
			x.To = nil
		}
		return on.Shift(ctx, x)
	}
	var got ShiftDone
	var err error
	for {
		if got, err = step(ctx, from, "give", nil); err != nil || !got.Busy {
			break
		}
		select {
		case <-ctx.Done():
		case <-time.After(shiftAgain):
		}
	}
	var missing []string
	if err == nil {
		var took ShiftDone
		if took, err = step(ctx, to, "take", got.Cover); err == nil {
			missing = took.Missing
		}
	}
	ctx = context.WithoutCancel(ctx) // what was begun is brought to an end
	if err != nil {
		off, lost := step(ctx, to, "void", nil)
		if lost != nil {
			return nil, ErrHalfway
		}
		if !off.Took {
			if _, lost := step(ctx, from, "back", nil); lost != nil {
				return nil, ErrHalfway
			}
			return nil, ErrKept
		}
	}
	_, _ = step(ctx, from, "done", nil) // or whoever looks at both later
	return missing, nil
}
