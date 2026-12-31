package pair

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net"
	"slices"
	"strings"
	"sync"
	"time"

	"tailscale.com/types/key"
)

// Other is another Mac of the user, that this one can look at.
type Other struct {
	Marker string `json:"marker,omitempty"`
	ID     string `json:"id"`
	// Name is what it calls itself, and Alias what the user calls it here.
	Name  string `json:"name"`
	Alias string `json:"alias,omitempty"`
	// Key is what it comes with when it looks at this Mac. Empty until it said.
	Key     string `json:"key,omitempty"`
	Node    string `json:"node"`
	Address string `json:"address"`
	// Seen is when it was last heard of, and On the accounts it was on call for
	// then, each with the chats it looked after, as desk.Shift has them. Stop are
	// those it has to stop for once it is there again: the user chose another Mac
	// meanwhile.
	Seen time.Time                  `json:"seen,omitzero"`
	On   map[string]json.RawMessage `json:"on,omitempty"`
	Stop []string                   `json:"stop,omitempty"`
	// Let is the scope that the user gave the other one here, by saying that the
	// numbers agree under a text that names it.
	Let int `json:"let,omitempty"`
	// Scope is what this Mac may do there, and Most what it could with a yes
	// over there. Both are as of the last connection since the app started, and
	// nothing before.
	Scope int `json:"-"`
	Most  int `json:"-"`
}

// Called is its name for the user.
func (o Other) Called() string {
	if o.Alias != "" {
		return o.Alias
	}
	return o.Name
}

// Macs is the list of them. Two Macs that were paired once can each look at the
// other: the one that asked is let in by the user over there, says where it can
// be reached itself, and lets the other in.
type Macs struct {
	Store Store
	// Host is this Mac's own side.
	Host *Host
	// Changed is called, on any goroutine, after the list changed.
	Changed func()

	dial   func(ctx context.Context, address, node string) (net.Conn, error)
	grants sync.Mutex // serialize changes to reciprocal authorization and device identity
	mu     sync.Mutex
	list   []Other
	read   bool
	// may are the Scope and Most of each by ID, and wires the connections.
	may   map[string][2]int
	wires map[string]*wire
}

func NewMacs(store Store, h *Host) *Macs {
	m := &Macs{Store: store, Host: h, Changed: func() {}, dial: dial}
	h.Back, h.Gone = m.back, m.gone
	return m
}

// load is called with mu held.
func (m *Macs) load() error {
	if m.read {
		return nil
	}
	b, err := m.Store.Load()
	if err == nil && len(b) > 0 {
		err = json.Unmarshal(b, &m.list)
	}
	m.read = err == nil // a list that cannot be read is not written over
	return err
}

// change writes the list anew.
func (m *Macs) change(fn func(list []Other) []Other) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.load(); err != nil {
		return err
	}
	list := fn(slices.Clone(m.list))
	var b []byte // an empty list leaves nothing behind
	if len(list) > 0 {
		var err error
		if b, err = json.Marshal(list); err != nil {
			return err
		}
	}
	if err := m.Store.Save(b); err != nil {
		return err
	}
	m.list = list
	return nil
}

func (m *Macs) List() ([]Other, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	err := m.load()
	list := slices.Clone(m.list)
	for i, o := range list {
		list[i].Scope, list[i].Most = m.may[o.ID][0], m.may[o.ID][1]
	}
	return list, err
}

// More asks the user, on the other Mac, to let this one do everything there. It
// is answered by a click over there, and by nothing that is sent from here.
func (m *Macs) More(id string) error {
	m.mu.Lock()
	w := m.wires[id]
	m.mu.Unlock()
	if w == nil {
		return ErrUnpaired
	}
	_, err := w.Write([]byte("{\"do\":\"more\"}\n"))
	return err
}

// met notes a new connection and what may be done over it.
func (m *Macs) met(id string, w *wire, scope, most int) {
	m.mu.Lock()
	if m.may == nil {
		m.may, m.wires = map[string][2]int{}, map[string]*wire{}
	}
	news := m.may[id] != [2]int{scope, most}
	m.may[id], m.wires[id] = [2]int{scope, most}, w
	m.mu.Unlock()
	if news {
		m.Changed()
	}
}

func (m *Macs) find(is func(Other) bool) (Other, bool) {
	list, _ := m.List()
	if i := slices.IndexFunc(list, is); i >= 0 {
		return list[i], true
	}
	return Other{}, false
}

func (m *Macs) edit(id string, fn func(*Other)) error {
	return m.change(func(list []Other) []Other {
		for i := range list {
			if list[i].ID == id {
				fn(&list[i])
			}
		}
		return list
	})
}

// put adds one in the place of any that has the same address: it was paired
// before, and one of the two forgot.
func (m *Macs) put(o Other) error {
	o.ID = rand.Text()
	var old []string
	err := m.change(func(list []Other) []Other {
		list = slices.DeleteFunc(list, func(x Other) bool {
			if x.Address != o.Address {
				return false
			}
			if x.Key != "" && x.Key != o.Key {
				old = append(old, x.Key)
			}
			if o.Alias == "" {
				o.Alias = x.Alias
			}
			return true
		})
		return append(list, o)
	})
	if err != nil {
		return err
	}
	for _, k := range old {
		_ = m.Host.Remove(k)
	}
	m.Changed()
	return nil
}

type held struct{ b []byte }

func (h *held) Load() ([]byte, error) { return h.b, nil }
func (h *held) Save(b []byte) error   { h.b = b; return nil }

func addressDigest(address string) string {
	sum := sha256.Sum256([]byte(address))
	return hex.EncodeToString(sum[:])
}

func (h *Host) marker(address string) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, old := range h.kept.Retired {
		if old.Digest == addressDigest(address) {
			return old.Marker
		}
	}
	return rand.Text()
}

// Pair asks the Mac behind a link to take this one. It calls code with what
// both have to show. The local entry is saved only after the user agreed over there and, by
// closing sure, here: a link that somebody sent must not be enough.
func (m *Macs) Pair(ctx context.Context, link string, code func(string), sure <-chan struct{}) error {
	address, ok := addressIn(link)
	if !ok {
		return ErrLink
	}
	if mine, err := m.Host.address(ctx); err != nil {
		return err
	} else if mine == address {
		return ErrSelf
	}
	defer func() { go m.Host.rest() }()
	if len(m.Host.Status().Phones) >= phonesMax {
		return errors.New("device limit reached")
	}
	ctx, cancel := context.WithTimeout(ctx, openFor)
	defer cancel()
	one := &Mac{Store: &held{}, dial: m.dial, isMac: true}
	if err := one.Pair(ctx, link, m.Host.Status().Name, code); err != nil {
		// Approval can reach disk before its reply reaches us. Use the pending
		// credentials once more before discarding this temporary store.
		if k, loadErr := one.load(); loadErr == nil && k.Next != nil {
			m.bye(Other{Address: k.Next.Address, Node: k.Next.Node})
		}
		return err
	}
	k, err := one.load()
	if err != nil {
		return err
	}
	o := Other{Name: k.Name, Node: k.Node, Address: k.Address, Seen: time.Now(), Let: Everything}
	select {
	case <-sure:
	case <-ctx.Done():
	}
	m.grants.Lock()
	previous, replaced := m.find(func(x Other) bool { return x.Address == address })
	o.Marker = m.Host.marker(address)
	if replaced && previous.Marker != "" {
		o.Marker = previous.Marker
	}
	if err = ctx.Err(); err == nil {
		if len(m.Host.Status().Phones) >= phonesMax {
			err = errors.New("device limit reached")
		} else {
			err = m.put(o)
		}
	}
	m.grants.Unlock()
	if err != nil {
		m.bye(o)
		return err
	}
	// Only the old authenticated connection may retire the old grant.
	if replaced {
		m.bye(previous)
	}
	return nil
}

// back is the answer of a Mac that was told where to look back.
type back struct {
	ID *int `json:"id"`
	OK struct {
		Key string `json:"key"`
	} `json:"ok"`
	Error string `json:"error,omitempty"`
}

// Dial connects to the service of another Mac. As long as that one cannot look
// back, it is told how.
func (m *Macs) Dial(ctx context.Context, id string) (io.ReadWriteCloser, error) {
	o, ok := m.find(func(o Other) bool { return o.ID == id })
	if !ok {
		return nil, ErrUnpaired
	}
	mac := &Mac{dial: m.dial, isMac: true}
	w, name, err := mac.connect(ctx, known{Node: o.Node, Address: o.Address})
	if err != nil {
		return nil, err
	}
	if name != o.Name {
		if m.edit(id, func(o *Other) { o.Name = name }) == nil {
			m.Changed()
		}
	}
	if o.Key == "" {
		if err := m.both(ctx, w, o); err != nil {
			_ = w.Close()
			return nil, err
		}
	}
	if _, ok := m.find(func(x Other) bool { return x.ID == id }); !ok {
		_ = w.Close()
		return nil, ErrUnpaired
	}
	m.met(id, w, mac.scope, mac.most)
	go w.beat()
	return w, nil
}

// both lets the other Mac look at this one. An app that let this Mac in as a
// phone refuses, as one from before this does, until the two are paired anew.
func (m *Macs) both(ctx context.Context, w *wire, o Other) error {
	address, err := m.Host.address(ctx)
	if err != nil {
		return err
	}
	defer context.AfterFunc(ctx, func() { _ = w.Close() })()
	b, _ := json.Marshal(map[string]any{"id": 0, "do": "back", "marker": o.Marker, "address": address, "name": m.Host.Status().Name})
	if _, err := w.Write(append(b, '\n')); err != nil {
		return err
	}
	var got back
	for got.ID == nil || *got.ID != 0 { // the service may have a word before
		_ = w.SetReadDeadline(time.Now().Add(patience))
		if !w.in.Scan() {
			return errors.Join(w.in.Err(), io.ErrUnexpectedEOF)
		}
		got = back{}
		_ = json.Unmarshal(w.in.Bytes(), &got)
	}
	var k key.NodePublic
	if got.Error != "" || k.UnmarshalText([]byte(got.OK.Key)) != nil {
		go m.Host.rest()
		return nil
	}
	m.grants.Lock()
	defer m.grants.Unlock()
	current, ok := m.find(func(x Other) bool { return x.ID == o.ID })
	if !ok {
		return ErrUnpaired
	}
	if current.Key != "" {
		if current.Key != got.OK.Key {
			return ErrUnpaired
		}
		return nil
	}
	if slices.ContainsFunc(m.Host.Status().Phones, func(p Phone) bool { return p.Key == got.OK.Key }) {
		return ErrUnpaired
	}
	p := Phone{Key: got.OK.Key, Name: o.Name, Since: time.Now(), Mac: true, Scope: o.Let}
	if o.Let > 0 {
		p.Agreed = p.Since
	}
	if err := m.Host.add(p); err != nil {
		return err
	}
	if err := m.edit(o.ID, func(o *Other) { o.Key = got.OK.Key }); err != nil {
		return errors.Join(err, m.Host.Remove(got.OK.Key))
	}
	return m.Host.Start(ctx) // it may have gone to rest meanwhile
}

// back is the other end of both: a Mac that the user let in says where it is.
func (m *Macs) back(from, name, address, marker string) (string, error) {
	m.grants.Lock()
	defer m.grants.Unlock()
	if !slices.ContainsFunc(m.Host.Status().Phones, func(p Phone) bool { return p.Mac && p.Key == from }) {
		return "", ErrUnpaired
	}
	o, ok := m.find(func(o Other) bool { return o.Key == from })
	if ok && o.Address != address {
		return "", ErrUnpaired
	}
	// A new key must not evict another Mac by claiming its address.
	if len(marker) > 64 {
		return "", ErrUnpaired
	}
	if previous, exists := m.find(func(x Other) bool { return x.Address == address }); exists && previous.Key != from && (marker == "" || marker != previous.Marker) {
		return "", ErrUnpaired
	}
	if !ok {
		node, err := key.NewNode().MarshalText()
		if err != nil {
			return "", err
		}
		o = Other{Marker: marker, Name: name, Key: from, Node: string(node), Address: address, Seen: time.Now()}
		if err := m.put(o); err != nil {
			return "", err
		}
	}
	var k key.NodePrivate
	if err := k.UnmarshalText([]byte(o.Node)); err != nil {
		return "", err
	}
	return k.Public().String(), nil
}

// Rename gives one a name of the user's own; an empty one takes it back.
func (m *Macs) Rename(id, name string) error {
	if name = strings.TrimSpace(name); name != "" {
		name = nameOf(name)
	}
	defer m.Changed()
	return m.edit(id, func(o *Other) {
		if o.Alias = name; name == o.Name {
			o.Alias = ""
		}
	})
}

// Saw notes that one was there. It is written down when something else is so
// than before, or after a while.
func (m *Macs) Saw(id string, on map[string]json.RawMessage) {
	o, ok := m.find(func(o Other) bool { return o.ID == id })
	if ok && (!maps.EqualFunc(o.On, on, slices.Equal[json.RawMessage]) || time.Since(o.Seen) > 10*time.Minute) {
		if m.edit(id, func(o *Other) { o.Seen, o.On = time.Now(), on }) == nil {
			m.Changed()
		}
	}
}

// Owe notes for which accounts one has to stop when it is there again.
func (m *Macs) Owe(id string, stop []string) error {
	found := false
	err := m.edit(id, func(o *Other) {
		found = true
		if len(stop) == 0 {
			o.Stop = nil
			return
		}
		pending := slices.Clone(o.Stop)
		for _, k := range stop {
			if !slices.Contains(pending, k) {
				pending = append(pending, k)
			}
		}
		o.Stop = pending
	})
	if err != nil {
		return err
	}
	if !found {
		return ErrUnpaired
	}
	m.Changed()
	return nil
}

// Part unpairs both ways. The other Mac is told if it can be reached. If not,
// it still has this one on its list, and gets no answer.
func (m *Macs) Part(id string) error {
	m.grants.Lock()
	defer m.grants.Unlock()
	o, ok := m.find(func(o Other) bool { return o.ID == id })
	if !ok {
		return nil
	}
	if o.Key != "" {
		if err := m.Host.remove(o.Key, retiredMac{Digest: addressDigest(o.Address), Marker: o.Marker}); err != nil {
			return err
		}
	}
	err := m.change(func(list []Other) []Other {
		return slices.DeleteFunc(list, func(x Other) bool { return x.ID == id })
	})
	if err != nil {
		return err
	}
	m.Changed()
	go m.bye(o)
	return nil
}

// bye tells a Mac to forget this one.
func (m *Macs) bye(o Other) {
	ctx, cancel := context.WithTimeout(context.Background(), patience)
	defer cancel()
	w, _, err := (&Mac{dial: m.dial, isMac: true}).connect(ctx, known{Node: o.Node, Address: o.Address})
	if err != nil {
		return
	}
	defer w.Close()
	if _, err := w.Write([]byte("{\"id\":0,\"do\":\"bye\"}\n")); err != nil {
		return
	}
	for {
		_ = w.SetReadDeadline(time.Now().Add(patience))
		if !w.in.Scan() { // it hangs up
			return
		}
	}
}

// gone is told that another Mac unpaired.
func (m *Macs) gone(k string) {
	m.grants.Lock()
	defer m.grants.Unlock()
	if err := m.change(func(list []Other) []Other {
		return slices.DeleteFunc(list, func(x Other) bool { return x.Key == k })
	}); err == nil {
		m.Changed()
	}
}
