package keep

import (
	"encoding/json"
	"slices"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

const passesMax = 40

// Passes are the kinds of work that the user agreed to in the window. They are
// in the keychain and not with the files of the service, which every session
// can write. It is read once: what somebody puts there later is not believed.
type Passes struct {
	Store interface {
		Load() ([]byte, error)
		Save([]byte) error
	}
	Now func() time.Time

	mu   sync.Mutex
	read bool
	list []desk.Pass
}

// load has p.mu held.
func (p *Passes) load() error {
	if p.read {
		return nil
	}
	b, err := p.Store.Load()
	if err != nil {
		return err
	}
	if len(b) > 0 {
		var list []desk.Pass
		if json.Unmarshal(b, &list) == nil { // else as if there were none: the user is asked
			p.list = list
		}
	}
	p.read = true
	return nil
}

// put has p.mu held. What cannot be saved does not count.
func (p *Passes) put(list []desk.Pass) error {
	var b []byte
	if len(list) > 0 {
		var err error
		if b, err = json.Marshal(list); err != nil {
			return err
		}
	}
	if err := p.Store.Save(b); err != nil {
		return err
	}
	p.list = list
	return nil
}

// live has p.mu held.
func (p *Passes) live() []desk.Pass {
	now := p.Now()
	return slices.DeleteFunc(slices.Clone(p.list), func(x desk.Pass) bool { return !x.Until.After(now) })
}

// List is what holds now.
func (p *Passes) List() ([]desk.Pass, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return nil, err
	}
	return p.live(), nil
}

func (p *Passes) Keep(x desk.Pass) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return err
	}
	list := append(p.live(), x)
	return p.put(list[max(0, len(list)-passesMax):])
}

// Drop forgets those that the user took back, for this run also when the
// keychain does not answer.
func (p *Passes) Drop(ids []string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return err
	}
	list := slices.DeleteFunc(p.live(), func(x desk.Pass) bool { return slices.Contains(ids, x.ID) })
	err := p.put(list)
	p.list = list
	return err
}
