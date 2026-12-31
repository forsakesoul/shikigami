// Package owner asks whoever sits in front of this computer to prove that they
// own it, with Touch ID or the password. A click is no proof: a program that may
// control the computer clicks too. It is for what gives others much power, and
// is not asked for a single yes, nor for taking something back.
package owner

import (
	"context"
	"sync"

	"github.com/leeguooooo/shikigami/app/desk"
)

var one sync.Mutex

// Prove asks, and says what for: "Shikigami is trying to …". Only nil is a yes.
// Refused, failed and not possible here are all desk.ErrNotOwner. It waits for
// the user, so it is not for the main goroutine.
func Prove(ctx context.Context, what string) error {
	if !one.TryLock() { // one question at a time
		return desk.ErrNotOwner
	}
	defer one.Unlock()
	if what == "" || !ask(ctx, what, true) {
		return desk.ErrNotOwner
	}
	return nil
}
