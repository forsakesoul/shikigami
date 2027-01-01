package keep

import (
	"encoding/json"
	"slices"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

const agreedMax = 80

type yes interface {
	Key() string
	Holds(now time.Time) bool
}

// Passes are the kinds of work that the user agreed to in the window, and Grants
// the websites that sessions may sign in to.
type (
	Passes = Agreed[desk.Pass]
	Grants = Agreed[desk.Grant]
)

// Agreed is what the user said yes to for later. It is in the keychain and not
// with the files of the service, which every session can write. It is read once:
// what somebody puts there later is not believed.
type Agreed[T yes] struct {
	Store interface {
		Load() ([]byte, error)
		Save([]byte) error
	}
	Now func() time.Time

	mu   sync.Mutex
	read bool
	list []T
}

// load has p.mu held.
func (p *Agreed[T]) load() error {
	if p.read {
		return nil
	}
	b, err := p.Store.Load()
	if err != nil {
		return err
	}
	if len(b) > 0 {
		var list []T
		if json.Unmarshal(b, &list) == nil { // else as if there were none: the user is asked
			p.list = list
		}
	}
	p.read = true
	return nil
}

// put has p.mu held. What cannot be saved does not count.
func (p *Agreed[T]) put(list []T) error {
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
func (p *Agreed[T]) live() []T {
	now := p.Now()
	return slices.DeleteFunc(slices.Clone(p.list), func(x T) bool { return !x.Holds(now) })
}

// List is what holds now.
func (p *Agreed[T]) List() ([]T, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return nil, err
	}
	return p.live(), nil
}

func (p *Agreed[T]) Keep(x T) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return err
	}
	list := append(p.live(), x)
	return p.put(list[max(0, len(list)-agreedMax):])
}

// Drop forgets those that the user took back, for this run also when the
// keychain does not answer.
func (p *Agreed[T]) Drop(ids []string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return err
	}
	list := slices.DeleteFunc(p.live(), func(x T) bool { return slices.Contains(ids, x.Key()) })
	err := p.put(list)
	p.list = list
	return err
}

// Change replaces the one with that key, if it is still there.
func (p *Agreed[T]) Change(key string, to func(T) T) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.load(); err != nil {
		return err
	}
	list := p.live()
	i := slices.IndexFunc(list, func(x T) bool { return x.Key() == key })
	if i < 0 {
		return nil
	}
	list[i] = to(list[i])
	return p.put(list)
}
