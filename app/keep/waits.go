package keep

import (
	"encoding/json"
	"os"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Last is a list as it was when the phone last reached the Mac. It is locked as
// Days are.
type Last[T any] struct {
	Path string
	Key  Key

	mu   sync.Mutex
	last struct {
		At   time.Time
		List []T
	}
	read bool
}

// Waits is who waited for an answer, and Talk the conversation with the
// assistant.
type (
	Waits = Last[desk.Wait]
	Talk  = Last[desk.Spoken]
)

func (w *Last[T]) Load() ([]T, time.Time) {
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

func (w *Last[T]) Save(list []T, at time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.last.List, w.last.At, w.read = list, at, true
	if b, err := json.Marshal(w.last); err == nil {
		lock(w.Path, w.Key, b)
	}
}

// Clear forgets it, as when the phone is unpaired.
func (w *Last[T]) Clear() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.last.List, w.last.At, w.read = nil, time.Time{}, true
	_ = os.Remove(w.Path)
	_ = w.Key.Save(nil)
}
