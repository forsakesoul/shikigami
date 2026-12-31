// Package island shows what waits for the user in the Dynamic Island and on the
// lock screen of an iPhone. It stays there when the app is left. On Android it is
// a notification of what is new since then. Elsewhere it does nothing.
package island

import (
	"context"
	"strings"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/view"
)

// Show puts up what waits, in words of the app's language, or takes it away
// when nothing does. iOS lets it come up only while the app is open; later it
// can change, and end.
func Show(ctx context.Context, title string, w view.Waiting) error {
	p := mygo.Native("island")
	if !p.Available() {
		return nil
	}
	return p.Call(ctx, "show", map[string]any{
		"title": title, "count": len(w.IDs), "names": w.Names[:min(len(w.Names), 3)],
		"key": strings.Join(w.IDs, " "), "at": float64(w.At.UnixNano()) / float64(time.Second),
	}, nil)
}
