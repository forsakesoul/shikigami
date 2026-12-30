package keep

import (
	"encoding/json"
	"os"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Waits is who waited for an answer when the phone last reached the Mac. It is
// locked as Days are.
type Waits struct {
	Path string
	Key  Key

	mu   sync.Mutex
	last struct {
		At   time.Time
		List []desk.Wait
	}
	read bool
}

func (w *Waits) Load() ([]desk.Wait, time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if !w.read {
		w.read = true
		if b := unlock(w.Path, w.Key); b != nil {
			_ = json.Unmarshal(b, &w.last)
		}
	}
	return w.last.List, w.last.At
}

func (w *Waits) Save(list []desk.Wait, at time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.last.List, w.last.At, w.read = list, at, true
	if b, err := json.Marshal(w.last); err == nil {
		lock(w.Path, w.Key, b)
	}
}

// Clear forgets it, as when the phone is unpaired.
func (w *Waits) Clear() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.last.List, w.last.At, w.read = nil, time.Time{}, true
	_ = os.Remove(w.Path)
	_ = w.Key.Save(nil)
}
