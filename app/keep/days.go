package keep

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// daysMax is how many reports a phone keeps.
const daysMax = 14

// Days are the daily reports that a phone looked at last, for when the Mac
// cannot be reached. The file is locked with a key that stays in the keychain
// of this phone, so a backup of it is of no use to anybody.
type Days struct {
	Path string
	Key  interface {
		Load() ([]byte, error)
		Save([]byte) error
	}

	mu   sync.Mutex
	list []desk.Daily // the latest look last
	read bool
}

func (d *Days) lock(anew bool) (cipher.AEAD, error) {
	key, err := d.Key.Load()
	if err == nil && len(key) != 32 {
		if !anew {
			return nil, errors.New("no key")
		}
		key = random(32)
		err = d.Key.Save(key)
	}
	if err != nil {
		return nil, err
	}
	b, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(b)
}

func random(n int) []byte {
	b := make([]byte, n)
	_, _ = rand.Read(b) // never fails
	return b
}

// all has d.mu held.
func (d *Days) all() []desk.Daily {
	if d.read {
		return d.list
	}
	d.read = true
	b, err := os.ReadFile(d.Path)
	if err != nil {
		return nil
	}
	c, err := d.lock(false)
	if err != nil || len(b) < c.NonceSize() {
		return nil
	}
	if b, err = c.Open(nil, b[:c.NonceSize()], b[c.NonceSize():], nil); err == nil {
		_ = json.Unmarshal(b, &d.list)
	}
	return d.list
}

// Load returns the report of a day, or the latest one there is.
func (d *Days) Load(day string) (x desk.Daily, ok bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	for _, k := range d.all() {
		if k.Day == day || day == "" && k.Day > x.Day {
			x, ok = k, true
		}
	}
	if ok { // what is known of the other days is as of the last look
		last := d.list[len(d.list)-1]
		x.Days, x.Today, x.First = last.Days, last.Today, last.First
	}
	return x, ok
}

func (d *Days) Save(x desk.Daily) {
	d.mu.Lock()
	defer d.mu.Unlock()
	list := slices.DeleteFunc(slices.Clone(d.all()), func(k desk.Daily) bool { return k.Day == x.Day })
	list = append(list, x)
	d.list = list[max(0, len(list)-daysMax):]
	b, err := json.Marshal(d.list)
	if err != nil {
		return
	}
	c, err := d.lock(true)
	if err != nil {
		return
	}
	nonce := random(c.NonceSize())
	if os.MkdirAll(filepath.Dir(d.Path), 0o700) != nil {
		return
	}
	next := d.Path + "." + time.Now().Format("150405.000000")
	if os.WriteFile(next, c.Seal(nonce, nonce, b, nil), 0o600) != nil || os.Rename(next, d.Path) != nil {
		_ = os.Remove(next)
	}
}

// Clear forgets all, as when the phone is unpaired.
func (d *Days) Clear() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.list, d.read = nil, true
	_ = os.Remove(d.Path)
	_ = d.Key.Save(nil)
}
