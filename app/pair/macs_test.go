package pair

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"net"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/tailscale/tailcat"
	"tailscale.com/tailcfg"
	"tailscale.com/types/key"
)

// net2 is several Macs that reach each other by their addresses.
type net2 map[string]*wires

func (n net2) dial(ctx context.Context, address, node string) (net.Conn, error) {
	if w := n[address]; w != nil && w.h.tunnel != nil {
		return w.dial(ctx, address, node)
	}
	return nil, errors.New("no route")
}

// mac is one with the app. An old one knows nothing of other Macs.
func (n net2) mac(t *testing.T, name string, old bool) *Macs {
	t.Helper()
	ci := tailcat.ConnInfo{ServerPublic: tailcat.NodePublic{NodePublic: key.NewNode().Public()}, RegionID: tailcfg.DERPRegionID(1)}
	h := NewHost(name, &memory{}, echo)
	h.Prove = func(string) error { return nil }
	w := &wires{h: h, address: string(ci.Addr())}
	h.listen = func(context.Context, *Host, *kept) (tunnel, error) { w.closed = false; return w, nil }
	n[w.address] = w
	m := NewMacs(&memory{}, h)
	m.dial = n.dial
	if old {
		h.Back, h.Gone = nil, nil
	}
	if err := h.Start(t.Context()); err != nil {
		t.Fatal(err)
	}
	return m
}

func (m *Macs) all(t *testing.T) []Other {
	t.Helper()
	list, err := m.List()
	if err != nil {
		t.Fatal(err)
	}
	return list
}

// meet pairs two, both users agreeing.
func meet(t *testing.T, here, there *Macs) {
	t.Helper()
	open(t, there.Host)
	sure := make(chan struct{})
	err := here.Pair(t.Context(), there.Host.Status().Link, func(code string) {
		synctest.Wait()
		a := there.Host.Status().Asking
		if a == nil || a.Code != code || !a.Mac || a.Name != here.Host.Status().Name {
			t.Errorf("asks as %+v, here it says %q", a, code)
			return
		}
		if err := there.Host.Answer(a.Key, true); err != nil {
			t.Error(err)
		}
		close(sure)
	}, sure)
	if err != nil {
		t.Fatal(err)
	}
}

func reaches(t *testing.T, m *Macs, id string) io.ReadWriteCloser {
	t.Helper()
	c, err := m.Dial(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if got := talk(t, c, `{"id":1,"do":"act","act":{"do":"pause"}}`); !strings.Contains(got, "pause") {
		t.Errorf("the service got %s", got)
	}
	// Whom to trust takes the yes for everything, and signing in is never for it.
	whole := slices.ContainsFunc(m.all(t), func(o Other) bool { return o.ID == id && o.Scope >= Everything })
	if got := talk(t, c, `{"id":2,"do":"act","act":{"do":"trust","id":"c"}}`); strings.Contains(got, "readonly") == whole {
		t.Errorf("a Mac trusts people, allowed everything %v: %s", whole, got)
	}
	if got := talk(t, c, `{"id":3,"do":"act","act":{"do":"connect","app":"slack"}}`); !strings.Contains(got, "readonly") {
		t.Errorf("a Mac signs in: %s", got)
	}
	return c
}

func TestMacsLookAtEachOther(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		meet(t, laptop, studio)
		there := laptop.all(t)
		if len(there) != 1 || there[0].Name != "Studio" || len(studio.all(t)) != 0 {
			t.Fatalf("%+v, %+v", there, studio.all(t))
		}
		c := reaches(t, laptop, there[0].ID)
		back := studio.all(t)
		if len(back) != 1 || back[0].Name != "Laptop" {
			t.Fatalf("the other way: %+v", back)
		}
		d := reaches(t, studio, back[0].ID)
		// Again, nothing is added.
		_ = c.Close()
		c = reaches(t, laptop, there[0].ID)
		if a, b := laptop.all(t), studio.all(t); len(a) != 1 || len(b) != 1 || len(laptop.Host.Status().Phones) != 1 || len(studio.Host.Status().Phones) != 1 {
			t.Errorf("%+v, %+v", a, b)
		}
		// A new name arrives with the next connection; one given here stays.
		if err := studio.Host.Rename(" Study\n "); err != nil {
			t.Fatal(err)
		}
		_ = c.Close()
		c = reaches(t, laptop, there[0].ID)
		if o := laptop.all(t)[0]; o.Called() != "Study" {
			t.Errorf("called %q", o.Called())
		}
		_ = laptop.Rename(there[0].ID, "Upstairs")
		if o := laptop.all(t)[0]; o.Called() != "Upstairs" || o.Name != "Study" {
			t.Errorf("%+v", o)
		}
		// Unpaired on one side, it is on both.
		if err := studio.Part(back[0].ID); err != nil {
			t.Fatal(err)
		}
		synctest.Wait()
		if a, b := laptop.all(t), studio.all(t); len(a)+len(b) != 0 || len(laptop.Host.Status().Phones)+len(studio.Host.Status().Phones) != 0 {
			t.Errorf("left: %+v, %+v", a, b)
		}
		_, _ = c.Close(), d.Close()
		laptop.Host.Close()
		studio.Host.Close()
		synctest.Wait()
	})
}

// A link that somebody sent, and a yes over there, are not enough.
func TestNothingWithoutAYesHere(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, other := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		open(t, other.Host)
		ctx, cancel := context.WithCancel(t.Context())
		done := make(chan error, 1)
		go func() {
			done <- laptop.Pair(ctx, other.Host.Status().Link, func(string) {
				synctest.Wait()
				_ = other.Host.Answer(other.Host.Status().Asking.Key, true)
			}, nil)
		}()
		time.Sleep(time.Minute)
		synctest.Wait()
		if len(laptop.all(t)) != 0 || len(laptop.Host.Status().Phones) != 0 {
			t.Error("paired before the yes")
		}
		cancel()
		if err := <-done; !errors.Is(err, context.Canceled) {
			t.Error(err)
		}
		synctest.Wait()
		if len(laptop.all(t)) != 0 || len(other.Host.Status().Phones) != 0 || len(other.all(t)) != 0 {
			t.Errorf("left over: %+v, %+v", laptop.all(t), other.Host.Status().Phones)
		}
		laptop.Host.Close()
		other.Host.Close()
		synctest.Wait()
	})
}

func TestMacsRefused(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		open(t, laptop.Host)
		if err := laptop.Pair(t.Context(), laptop.Host.Status().Link, nil, nil); !errors.Is(err, ErrSelf) {
			t.Errorf("its own link: %v", err)
		}
		laptop.Host.CloseLink()
		open(t, studio.Host)
		err := laptop.Pair(t.Context(), studio.Host.Status().Link, func(string) {
			synctest.Wait()
			_ = studio.Host.Answer(studio.Host.Status().Asking.Key, false)
		}, nil)
		if !errors.Is(err, ErrRefused) || len(laptop.all(t)) != 0 {
			t.Errorf("turned away: %v, %+v", err, laptop.all(t))
		}
		// A phone cannot say where to look back, nor say goodbye for others.
		m := phone(n[studio.Host.tunnel.Address()])
		if err := join(t, studio.Host, m, true); err != nil {
			t.Fatal(err)
		}
		c, err := m.Dial(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		if got := talk(t, c, `{"id":0,"do":"back","address":"`+studio.Host.tunnel.Address()+`"}`); !strings.Contains(got, "unknown") {
			t.Errorf("a phone got %s", got)
		}
		_ = c.Close()
		laptop.Host.Close()
		studio.Host.Close()
		synctest.Wait()
	})
}

// A Mac may do more than a phone, and it is one only if the user agreed to a
// Mac. A key let in as a phone gains nothing by calling itself one later.
func TestAPhoneIsNoMac(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		studio := n.mac(t, "Studio", false)
		open(t, studio.Host)
		m := phone(n[studio.Host.tunnel.Address()])
		if err := join(t, studio.Host, m, true); err != nil {
			t.Fatal(err)
		}
		m.isMac = true
		for _, line := range []string{`{"id":0,"do":"back","address":"` + studio.Host.tunnel.Address() + `"}`, `{"id":0,"do":"bye"}`} {
			c, err := m.Dial(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			if got := talk(t, c, line); !strings.Contains(got, "unknown") {
				t.Errorf("%s: %s", line, got)
			}
			_ = c.Close()
		}
		if p := studio.Host.Status().Phones; len(p) != 1 || p[0].Mac || len(studio.all(t)) != 0 {
			t.Errorf("%+v, %+v", p, studio.all(t))
		}
		studio.Host.Close()
		synctest.Wait()
	})
}

// With an app from before this, one way works. It let in a phone, as far as it
// knew: also once it is up to date, the other way needs a new yes as a Mac.
func TestAnOldMac(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", true)
		open(t, studio.Host)
		sure := make(chan struct{})
		close(sure)
		if err := laptop.Pair(t.Context(), studio.Host.Status().Link, func(string) {
			synctest.Wait()
			_ = studio.Host.Answer(studio.Host.Status().Asking.Key, true)
		}, sure); err != nil {
			t.Fatal(err)
		}
		id := laptop.all(t)[0].ID
		_ = reaches(t, laptop, id).Close()
		if len(laptop.Host.Status().Phones) != 0 {
			t.Error("let somebody in who never said who they are")
		}
		studio.Host.mu.Lock()
		studio.Host.kept.Phones[0].Mac = false // it knew of none
		studio.Host.mu.Unlock()
		studio.Host.Back, studio.Host.Gone = studio.back, studio.gone
		_ = reaches(t, laptop, id).Close()
		if len(studio.all(t)) != 0 || len(laptop.Host.Status().Phones) != 0 {
			t.Errorf("after the update, without a yes: %+v", studio.all(t))
		}
		meet(t, laptop, studio)
		_ = reaches(t, laptop, laptop.all(t)[0].ID).Close()
		if len(laptop.all(t)) != 1 || len(studio.all(t)) != 1 || len(laptop.Host.Status().Phones) != 1 {
			t.Errorf("paired anew: %+v, %+v", laptop.all(t), studio.all(t))
		}
		laptop.Host.Close()
		studio.Host.Close()
		synctest.Wait()
	})
}

// What another Mac looked after is there after a restart.
func TestSaw(t *testing.T) {
	kept := &memory{}
	h := NewHost("Laptop", &memory{}, echo)
	m := NewMacs(kept, h)
	if err := m.change(func(list []Other) []Other { return append(list, Other{ID: "a", Name: "Studio"}) }); err != nil {
		t.Fatal(err)
	}
	if m.Owe("a", []string{"lark me"}) != nil || m.Owe("a", []string{"wechat me", "lark me"}) != nil || len(m.all(t)[0].Stop) != 2 {
		t.Fatal("pending stops lost or duplicated")
	}
	if !errors.Is(m.Owe("missing", []string{"lark me"}), ErrUnpaired) {
		t.Fatal("recorded stop for missing device")
	}
	scope := `{"all":false,"targets":[{"chat":"c"}]}`
	m.Saw("a", map[string]json.RawMessage{"lark me": json.RawMessage(scope)})
	if o := NewMacs(kept, h).all(t)[0]; string(o.On["lark me"]) != scope || o.Seen.IsZero() {
		t.Errorf("%+v", o)
	}
}

// Paired again after one side forgot, there is one entry and one key.
func TestPairedAgain(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		for range 2 {
			meet(t, laptop, studio)
			_ = reaches(t, laptop, laptop.all(t)[0].ID).Close()
			synctest.Wait()
		}
		if len(laptop.all(t)) != 1 || len(studio.all(t)) != 1 || len(laptop.Host.Status().Phones) != 1 || len(studio.Host.Status().Phones) != 1 {
			t.Errorf("%+v, %+v; %+v, %+v", laptop.all(t), studio.all(t), laptop.Host.Status().Phones, studio.Host.Status().Phones)
		}
		laptop.Host.Close()
		studio.Host.Close()
		synctest.Wait()
	})
}

// Disconnected here while the other one was off, that one still has this Mac on
// its list. Paired again, both can look at each other, and the old entry is gone.
func TestPairedAfterOneForgot(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		synctest.Test(t, func(t *testing.T) {
			n := net2{}
			laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
			defer laptop.Host.Close()
			defer studio.Host.Close()
			if reverse {
				meet(t, studio, laptop)
				_ = reaches(t, studio, studio.all(t)[0].ID).Close()
			} else {
				meet(t, laptop, studio)
				_ = reaches(t, laptop, laptop.all(t)[0].ID).Close()
			}
			at := studio.Host.tunnel.Address()
			off := n[at]
			delete(n, at)
			if err := laptop.Part(laptop.all(t)[0].ID); err != nil {
				t.Fatal(err)
			}
			synctest.Wait()
			n[at] = off
			if len(laptop.all(t)) != 0 || len(studio.all(t)) != 1 {
				t.Fatalf("%+v, %+v", laptop.all(t), studio.all(t))
			}
			meet(t, laptop, studio)
			_ = reaches(t, laptop, laptop.all(t)[0].ID).Close()
			synctest.Wait()
			if len(studio.all(t)) != 1 || len(studio.Host.Status().Phones) != 1 {
				t.Fatalf("%+v, %+v", studio.all(t), studio.Host.Status().Phones)
			}
			_ = reaches(t, studio, studio.all(t)[0].ID).Close()
		})
	}
}

// Disconnected while the other Mac is still being let in, it stays out.
func TestPartWhileLetIn(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		a, b := n.mac(t, "A", false), n.mac(t, "B", false)
		defer a.Host.Close()
		defer b.Host.Close()
		meet(t, a, b)
		id := a.all(t)[0].ID
		b.Host.Back = func(from, name, address, marker string) (string, error) {
			mine, err := b.back(from, name, address, marker)
			if err := a.Part(id); err != nil {
				t.Error(err)
			}
			return mine, err
		}
		if c, err := a.Dial(t.Context(), id); err == nil {
			_ = c.Close()
			t.Error("connected all the same")
		}
		synctest.Wait()
		if len(a.all(t)) != 0 || len(a.Host.Status().Phones) != 0 {
			t.Errorf("%+v, %+v", a.all(t), a.Host.Status().Phones)
		}
	})
}

type unavailableList struct{ memory }

func (*unavailableList) Save([]byte) error { return errors.New("list unavailable") }

func TestPairRollbackAndCapacity(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		a, b := n.mac(t, "A", false), n.mac(t, "B", false)
		defer a.Host.Close()
		defer b.Host.Close()
		a.Store = &unavailableList{}
		open(t, b.Host)
		yes := make(chan struct{})
		err := a.Pair(t.Context(), b.Host.Status().Link, func(string) {
			synctest.Wait()
			if err := b.Host.Answer(b.Host.Status().Asking.Key, true); err != nil {
				t.Fatal(err)
			}
			close(yes)
		}, yes)
		synctest.Wait()
		if err == nil || len(b.Host.Status().Phones) != 0 {
			t.Fatal("failed save left a remote grant")
		}
		for range phonesMax {
			if err := a.Host.add(Phone{Key: key.NewNode().Public().String()}); err != nil {
				t.Fatal(err)
			}
		}
		open(t, b.Host)
		if err := a.Pair(t.Context(), b.Host.Status().Link, func(string) { t.Fatal("asked despite device limit") }, nil); err == nil {
			t.Fatal("paired beyond limit")
		}
	})
}

func TestBackKeepsDeviceIdentity(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		a, b := n.mac(t, "A", false), n.mac(t, "B", false)
		defer a.Host.Close()
		defer b.Host.Close()
		meet(t, a, b)
		_ = reaches(t, a, a.all(t)[0].ID).Close()
		old := a.all(t)[0]
		second := key.NewNode().Public().String()
		if err := a.Host.add(Phone{Key: second, Mac: true}); err != nil {
			t.Fatal(err)
		}
		if _, err := a.back(second, "C", old.Address, rand.Text()); err == nil || a.all(t)[0].ID != old.ID {
			t.Fatal("first connection took another address")
		}
		if _, err := a.back(second, "C", "elsewhere", ""); err != nil {
			t.Fatal(err)
		}
		if _, err := a.back(second, "C", old.Address, ""); err == nil || len(a.all(t)) != 2 || a.all(t)[0].ID != old.ID || a.all(t)[0].Key != old.Key {
			t.Fatal("another Mac replaced an existing device")
		}
		changed := 0
		a.Changed = func() { changed++ }
		a.Saw(old.ID, map[string]json.RawMessage{"lark me": json.RawMessage("null")})
		if changed != 1 {
			t.Fatal("sighting did not update the view")
		}
	})
}

func TestCancelWhileApprovalReturns(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		a, b := n.mac(t, "A", false), n.mac(t, "B", false)
		defer a.Host.Close()
		defer b.Host.Close()
		open(t, b.Host)
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		err := a.Pair(ctx, b.Host.Status().Link, func(string) {
			synctest.Wait()
			if err := b.Host.Answer(b.Host.Status().Asking.Key, true); err != nil {
				t.Fatal(err)
			}
			cancel()
			synctest.Wait()
		}, nil)
		synctest.Wait()
		if !errors.Is(err, context.Canceled) || len(b.Host.Status().Phones) != 0 || len(a.all(t)) != 0 {
			t.Fatal("cancelled handshake retained a grant", err)
		}
	})
}

func TestRenameDuringStartup(t *testing.T) {
	n := net2{}
	a := n.mac(t, "A", false)
	defer a.Host.Close()
	listen := a.Host.listen
	a.Host.listen = func(ctx context.Context, h *Host, k *kept) (tunnel, error) {
		if err := h.Rename("Updated"); err != nil {
			t.Fatal(err)
		}
		return listen(ctx, h, k)
	}
	if _, err := a.Host.address(t.Context()); err != nil {
		t.Fatal(err)
	}
	if a.Host.Status().Name != "Updated" {
		t.Fatal("lost rename during startup")
	}
}
