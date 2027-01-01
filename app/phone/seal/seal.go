// Package seal is the key that this phone agrees with for its owner. It is made
// in the phone's secure chip and never leaves it, and it signs only after the
// phone knew its owner's face or finger. When those change, it is gone.
package seal

import (
	"context"
	"errors"
	"runtime"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Key is one, or nil where a phone cannot have it.
func Key() *Chip {
	if runtime.GOOS != "ios" && runtime.GOOS != "android" {
		return nil
	}
	return &Chip{mygo.Native("seal")}
}

type Chip struct{ p *mygo.NativePlugin }

// Public is what others know it by: a point of P-256, not compressed. Without
// make it is empty when there is no key yet.
func (c *Chip) Public(ctx context.Context, make bool) ([]byte, error) {
	var x struct{ Key []byte }
	err := c.p.Call(ctx, "key", map[string]bool{"make": make}, &x)
	return x.Key, plain(err)
}

// Sign asks for the face or finger, saying why.
func (c *Chip) Sign(ctx context.Context, text []byte, why string) ([]byte, error) {
	var x struct{ Sig []byte }
	err := c.p.Call(ctx, "sign", map[string]any{"text": text, "reason": why}, &x)
	return x.Sig, plain(err)
}

func plain(err error) error {
	n, ok := errors.AsType[*mygo.NativeError](err)
	if !ok {
		return err
	}
	switch n.Code {
	case "Canceled", "NotRecognized":
		return desk.ErrNotOwner
	case "Gone":
		return desk.ErrSealGone
	case "Unavailable", "NotEnrolled", "PasscodeNotSet":
		return desk.ErrNoFace
	}
	return err
}
