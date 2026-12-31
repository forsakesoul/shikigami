package screen

import (
	"os"
	"runtime"
	"sync"
	"time"

	"github.com/ebitengine/purego"
	"github.com/ebitengine/purego/objc"
)

type nsRect struct{ X, Y, W, H float64 }
type nsPoint struct{ X, Y float64 }
type nsInsets struct{ Top, Left, Bottom, Right float64 }

var (
	windowList  func(options, relativeTo uint32) objc.ID
	sessionInfo func() objc.ID
	watched     func() bool
	release     func(objc.ID)
	untouched   func(state int32, kind uint32) float64
	assertions  func(*objc.ID) int32
	displayUUID func(display uint32) objc.ID
	uuidText    func(allocator, uuid objc.ID) objc.ID

	load = sync.OnceValue(func() bool {
		if _, err := purego.Dlopen("/System/Library/Frameworks/AppKit.framework/AppKit", purego.RTLD_LAZY|purego.RTLD_GLOBAL); err != nil {
			return false
		}
		cg, err := purego.Dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", purego.RTLD_LAZY|purego.RTLD_GLOBAL)
		if err != nil {
			return false
		}
		cf, err := purego.Dlopen("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", purego.RTLD_LAZY|purego.RTLD_GLOBAL)
		if err != nil {
			return false
		}
		io, err := purego.Dlopen("/System/Library/Frameworks/IOKit.framework/IOKit", purego.RTLD_LAZY|purego.RTLD_GLOBAL)
		if err != nil {
			return false
		}
		purego.RegisterLibFunc(&assertions, io, "IOPMCopyAssertionsByProcess")
		purego.RegisterLibFunc(&untouched, cg, "CGEventSourceSecondsSinceLastEventType")
		purego.RegisterLibFunc(&windowList, cg, "CGWindowListCopyWindowInfo")
		purego.RegisterLibFunc(&sessionInfo, cg, "CGSessionCopyCurrentDictionary")
		purego.RegisterLibFunc(&release, cf, "CFRelease")
		// Without them a display goes by its name.
		if cs, err := purego.Dlopen("/System/Library/Frameworks/ColorSync.framework/ColorSync", purego.RTLD_LAZY|purego.RTLD_GLOBAL); err == nil {
			if at, err := purego.Dlsym(cs, "CGDisplayCreateUUIDFromDisplayID"); err == nil {
				purego.RegisterLibFunc(&uuidText, cf, "CFUUIDCreateString")
				purego.RegisterFunc(&displayUUID, at)
			}
		}
		// Not a public function, so it may go.
		if at, err := purego.Dlsym(cg, "CGSIsScreenWatcherPresent"); err == nil {
			purego.RegisterFunc(&watched, at)
		}
		return true
	})
)

func sel(name string) objc.SEL { return objc.RegisterName(name) }

func class(name string) objc.ID { return objc.ID(objc.GetClass(name)) }

func text(s string) objc.ID {
	return class("NSString").Send(sel("stringWithUTF8String:"), s)
}

func pool(fn func()) {
	runtime.LockOSThread() // a pool belongs to its thread
	defer runtime.UnlockOSThread()
	p := class("NSAutoreleasePool").Send(sel("new"))
	defer p.Send(sel("drain"))
	fn()
}

// named tells which display x is.
func named(x objc.ID) (id, name string) {
	if s := x.Send(sel("localizedName")); s != 0 {
		name = objc.Send[string](s, sel("UTF8String"))
	}
	if displayUUID == nil {
		return name, name
	}
	u := displayUUID(uint32(number(x.Send(sel("deviceDescription")), "NSScreenNumber")))
	if u == 0 {
		return name, name
	}
	defer release(u)
	s := uuidText(0, u)
	if s == 0 {
		return name, name
	}
	defer release(s)
	return objc.Send[string](s, sel("UTF8String")), name
}

func number(dict objc.ID, key string) float64 {
	v := dict.Send(sel("objectForKey:"), text(key))
	if v == 0 {
		return 0
	}
	return objc.Send[float64](v, sel("doubleValue"))
}

// awake finds the processes that keep the display on.
func awake() map[int]bool {
	out := map[int]bool{}
	var all objc.ID
	if assertions(&all) != 0 || all == 0 {
		return out
	}
	defer release(all)
	pids := all.Send(sel("allKeys"))
	for i := range objc.Send[int](pids, sel("count")) {
		pid := pids.Send(sel("objectAtIndex:"), i)
		held := all.Send(sel("objectForKey:"), pid)
		for j := range objc.Send[int](held, sel("count")) {
			a := held.Send(sel("objectAtIndex:"), j)
			kind := a.Send(sel("objectForKey:"), text("AssertType"))
			if kind == 0 || number(a, "AssertLevel") == 0 {
				continue
			}
			for _, k := range []string{"PreventUserIdleDisplaySleep", "NoDisplaySleepAssertion"} {
				if objc.Send[bool](kind, sel("isEqualToString:"), text(k)) {
					out[int(objc.Send[int32](pid, sel("intValue")))] = true
				}
			}
		}
	}
	return out
}

// Look reads how things are now. It belongs on the main thread.
func Look() (s State) {
	if !load() {
		return State{Locked: true}
	}
	pool(func() {
		if d := sessionInfo(); d != 0 {
			s.Locked = number(d, "CGSSessionScreenIsLocked") != 0 || number(d, "kCGSSessionOnConsoleKey") == 0
			release(d)
		} else {
			s.Locked = true
		}
		s.hides = objc.Send[bool](class("NSUserDefaults").Send(sel("standardUserDefaults")), sel("boolForKey:"), text("_HIHideMenuBar"))
		s.Watched = watched != nil && watched()
		const combined, anyEvent = 0, ^uint32(0)
		s.Idle = time.Duration(untouched(combined, anyEvent) * float64(time.Second))
		screens := class("NSScreen").Send(sel("screens"))
		n := objc.Send[int](screens, sel("count"))
		var top float64 // Cocoa counts from the bottom of the primary display
		for i := range n {
			x := screens.Send(sel("objectAtIndex:"), i)
			f := objc.Send[nsRect](x, sel("frame"))
			if i == 0 {
				top = f.H
			}
			v := objc.Send[nsRect](x, sel("visibleFrame"))
			d := Display{Frame: Rect{f.X, top - f.Y - f.H, f.W, f.H}, Bar: f.Y + f.H - v.Y - v.H}
			d.ID, d.Name = named(x)
			if in := objc.Send[nsInsets](x, sel("safeAreaInsets")); in.Top > 0 {
				l, r := objc.Send[nsRect](x, sel("auxiliaryTopLeftArea")), objc.Send[nsRect](x, sel("auxiliaryTopRightArea"))
				if l.W > 0 && r.W > 0 {
					d.Notch = Rect{l.X + l.W, d.Frame.Y, r.X - l.X - l.W, in.Top}
				}
			}
			s.Displays = append(s.Displays, d)
		}
		var list []window
		const onScreen, noDesktop = 1, 16
		if all := windowList(onScreen|noDesktop, 0); all != 0 {
			for i := range objc.Send[int](all, sel("count")) {
				w := all.Send(sel("objectAtIndex:"), i)
				b := w.Send(sel("objectForKey:"), text("kCGWindowBounds"))
				if b == 0 || number(w, "kCGWindowAlpha") == 0 {
					continue
				}
				list = append(list, window{int(number(w, "kCGWindowOwnerPID")), int(number(w, "kCGWindowLayer")),
					Rect{number(b, "X"), number(b, "Y"), number(b, "Width"), number(b, "Height")}})
			}
			release(all)
		}
		front := class("NSWorkspace").Send(sel("sharedWorkspace")).Send(sel("frontmostApplication"))
		pid := 0
		if front != 0 {
			pid = int(objc.Send[int32](front, sel("processIdentifier")))
		}
		p := objc.Send[nsPoint](class("NSEvent"), sel("mouseLocation"))
		s.place(list, pid, os.Getpid(), awake(), Rect{X: p.X, Y: top - p.Y})
	})
	return s
}

// Float keeps a window over all others, on every Space.
func Float(window uintptr) {
	const overStatus = 27
	const everySpace, stationary, noCycle, besideFull = 1 << 0, 1 << 4, 1 << 6, 1 << 8
	const borderless, nonActivating = 0, 1 << 7
	w := objc.ID(window)
	// AppKit pushes a window with a title, even a hidden one, below the menu bar.
	w.Send(sel("setStyleMask:"), borderless|nonActivating)
	w.Send(sel("setLevel:"), overStatus)
	w.Send(sel("setCollectionBehavior:"), everySpace|stationary|noCycle|besideFull)
	w.Send(sel("setHidesOnDeactivate:"), false)
	w.Send(sel("setCanHide:"), false) // not with the app's own windows
}

// Ring plays one of the system's sounds.
func Ring() {
	pool(func() {
		if s := class("NSSound").Send(sel("soundNamed:"), text("Glass")); s != 0 {
			s.Send(sel("play"))
		}
	})
}
