package keep

import (
	"encoding/json"
	"os"
	"slices"
	"sync"

	"github.com/leeguooooo/shikigami/app/desk"
)

// daysMax is how many reports a phone keeps.
const daysMax = 14

// Days are the daily reports that a phone looked at last, for when the Mac
// cannot be reached. The file is locked with a key that stays in the keychain
// of this phone, so a backup of it is of no use to anybody.
type Days struct {
	Path string
	Key  Key

	mu   sync.Mutex
	list []desk.Daily // the latest look last
	read bool
}

// all has d.mu held.
func (d *Days) all() []desk.Daily {
	if d.read {
		return d.list
	}
	d.read = true
	if b := unlock(d.Path, d.Key); b != nil {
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
	if b, err := json.Marshal(d.list); err == nil {
		lock(d.Path, d.Key, b)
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
