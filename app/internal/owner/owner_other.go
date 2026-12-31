//go:build !darwin

package owner

import "context"

// Can tells whether this system can ask at all.
const Can = false

func ask(context.Context, string, bool) bool { return false }
