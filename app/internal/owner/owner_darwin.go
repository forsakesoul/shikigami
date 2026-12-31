package owner

import (
	"context"
	"runtime"
	"sync"

	"github.com/ebitengine/purego"
	"github.com/ebitengine/purego/objc"
)

// Can tells whether this system can ask at all.
const Can = true

// byOwner is LAPolicyDeviceOwnerAuthentication: Touch ID or a watch, else the
// password of the account.
const byOwner = 2

var load = sync.OnceValue(func() bool {
	_, err := purego.Dlopen("/System/Library/Frameworks/LocalAuthentication.framework/LocalAuthentication", purego.RTLD_LAZY|purego.RTLD_GLOBAL)
	return err == nil && objc.GetClass("LAContext") != 0
})

// ask makes a new context each time, so that no earlier yes counts. Without
// panel nothing is shown, and the answer is no; that is for the test.
func ask(ctx context.Context, what string, panel bool) bool {
	if !load() || ctx.Err() != nil {
		return false
	}
	sel := objc.RegisterName
	runtime.LockOSThread() // a pool belongs to its thread
	pool := objc.ID(objc.GetClass("NSAutoreleasePool")).Send(sel("new"))
	la := objc.ID(objc.GetClass("LAContext")).Send(sel("new"))
	said := make(chan bool, 1)
	reply := objc.NewBlock(func(_ objc.Block, ok bool, _ objc.ID) {
		select {
		case said <- ok:
		default:
		}
	})
	can := la != 0
	if can {
		la.Send(sel("setInteractionNotAllowed:"), !panel)
		reason := objc.ID(objc.GetClass("NSString")).Send(sel("stringWithUTF8String:"), what)
		la.Send(sel("evaluatePolicy:localizedReason:reply:"), byOwner, reason, reply)
	}
	pool.Send(sel("drain"))
	runtime.UnlockOSThread()
	if !can {
		reply.Release()
		return false
	}
	yes := false
	select {
	case yes = <-said:
	case <-ctx.Done():
		la.Send(sel("invalidate")) // takes the panel away, and answers no
		<-said
	}
	la.Send(sel("release"))
	reply.Release()
	return yes && ctx.Err() == nil
}
