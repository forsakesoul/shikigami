package pair

import (
	"errors"
	"io"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// only is the one phone on the list of a Mac.
func (m *Macs) only(t *testing.T) Phone {
	t.Helper()
	p := m.Host.Status().Phones
	if len(p) != 1 {
		t.Fatalf("%+v", p)
	}
	return p[0]
}

// A yes from Lark is for what a phone may do. Everything takes a click in the
// app on the Mac that is looked at, and taking it back ends the connection.
func TestEverythingTakesAClick(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		defer laptop.Host.Close()
		defer studio.Host.Close()
		meet(t, laptop, studio) // its yes is Answer, as from Lark
		id := laptop.all(t)[0].ID
		if o := laptop.all(t)[0]; o.Scope != 0 || o.Most != 0 {
			t.Errorf("before any connection: %+v", o)
		}
		c := reaches(t, laptop, id)
		if o := laptop.all(t)[0]; o.Scope != 0 || o.Most != Everything || studio.only(t).All() {
			t.Fatalf("a yes from Lark let it do everything: %+v", o)
		}
		// Whoever pasted the link did not give away their own Mac by it.
		if p := laptop.only(t); p.All() || !p.Agreed.IsZero() {
			t.Errorf("%+v", p)
		}
		// It asks, and nothing changes by that.
		asks := func() {
			if err := laptop.More(id); err != nil {
				t.Fatal(err)
			}
			if got := next(t, c); !strings.Contains(got, "asked") {
				t.Errorf("%s", got)
			}
		}
		asks()
		key := studio.only(t).Key
		if s := studio.Host.Status(); s.Wants != key || studio.only(t).All() {
			t.Fatalf("%+v", s)
		}
		if err := studio.Host.Answer(key, true); err == nil || studio.only(t).All() {
			t.Fatal("answered like a new phone")
		}
		// Not more often than asksMost times an hour.
		for range asksMost + 2 {
			studio.Host.NotNow(key)
			asks()
		}
		if studio.Host.Status().Wants != "" {
			t.Error("asks without end")
		}
		// A click alone is none: whoever sits there has to prove who they are.
		told, asked := errors.New("canceled"), ""
		studio.Host.Prove = func(name string) error { asked = name; return told }
		if err := studio.Host.Let(key, true); !errors.Is(err, told) || asked != "Laptop" || studio.only(t).All() {
			t.Fatalf("%v, asked for %q", err, asked)
		}
		studio.Host.Prove = nil
		if err := studio.Host.Let(key, true); !errors.Is(err, desk.ErrNotOwner) || studio.only(t).All() {
			t.Fatal("let in with no way to prove it: ", err)
		}
		studio.Host.Prove = func(string) error { return nil }
		// The click.
		if err := studio.Host.Let(key, true); err != nil {
			t.Fatal(err)
		}
		if _, err := c.Read(make([]byte, 10)); err == nil {
			t.Error("the old connection goes on")
		}
		c = reaches(t, laptop, id)
		if o := laptop.all(t)[0]; o.Scope != Everything || !studio.only(t).All() {
			t.Errorf("%+v", o)
		}
		// Taken back, it is cut off at once, and that takes no proof.
		studio.Host.Prove = nil
		if err := studio.Host.Let(key, false); err != nil {
			t.Fatal(err)
		}
		if _, err := c.Read(make([]byte, 10)); err == nil {
			t.Error("still connected")
		}
		_ = reaches(t, laptop, id).Close()
		if o := laptop.all(t)[0]; o.Scope != 0 || studio.only(t).All() || !studio.only(t).Agreed.IsZero() {
			t.Errorf("%+v", o)
		}
		synctest.Wait()
	})
}

func next(t *testing.T, c io.Reader) string {
	t.Helper()
	b := make([]byte, 4096)
	n, err := c.Read(b)
	if err != nil {
		t.Fatal(err)
	}
	return string(b[:n])
}

// Admitted in the window, a new Mac may do everything, and a phone never.
func TestAdmit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		defer laptop.Host.Close()
		defer studio.Host.Close()
		open(t, studio.Host)
		sure := make(chan struct{})
		close(sure)
		if err := laptop.Pair(t.Context(), studio.Host.Status().Link, func(string) {
			synctest.Wait()
			if err := studio.Host.Admit(studio.Host.Status().Asking.Key); err != nil {
				t.Error(err)
			}
		}, sure); err != nil {
			t.Fatal(err)
		}
		_ = reaches(t, laptop, laptop.all(t)[0].ID).Close()
		if !studio.only(t).All() || laptop.all(t)[0].Scope != Everything {
			t.Errorf("%+v", studio.only(t))
		}
		h, w := setup(t)
		defer h.Close()
		open(t, h)
		m := phone(w)
		if err := m.Pair(t.Context(), h.Status().Link, "Phone", func(string) {
			synctest.Wait()
			_ = h.Admit(h.Status().Asking.Key)
		}); err != nil {
			t.Fatal(err)
		}
		if p := h.Status().Phones[0]; p.All() || p.Scope != 0 || h.Let(p.Key, true) == nil {
			t.Errorf("a phone: %+v", p)
		}
	})
}

// A question ends by itself, and with an app from before this none is asked.
func TestAskingEnds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		n := net2{}
		laptop, studio := n.mac(t, "Laptop", false), n.mac(t, "Studio", false)
		defer laptop.Host.Close()
		defer studio.Host.Close()
		meet(t, laptop, studio)
		id := laptop.all(t)[0].ID
		c := reaches(t, laptop, id)
		if err := laptop.More(id); err != nil {
			t.Fatal(err)
		}
		_ = next(t, c)
		go func() { _, _ = io.Copy(io.Discard, c) }()
		time.Sleep(openFor + time.Second)
		if studio.Host.Status().Wants != "" {
			t.Error("still asks")
		}
		_ = c.Close()
		synctest.Wait()
	})
}

// What another Mac changes is noted by the name of the step alone, and what it
// reads, or a phone does, is not.
func TestNoted(t *testing.T) {
	h, _ := setup(t)
	h.kept.Phones = []Phone{{Key: "mac", Name: "Studio", Mac: true}, {Key: "phone"}}
	got := []string{}
	h.Did = func(p Phone, what string) { got = append(got, p.Name+": "+what) }
	for _, key := range []string{"mac", "phone"} {
		for _, line := range []string{`{"id":1,"do":"hello"}`, `{"id":2,"do":"act","act":{"do":"reply","text":"secret"}}`, `{"id":3,"do":"shift","step":"take"}`,
			`{"id":4,"do":"free","ids":["x"]}`, `{"id":5,"do":"free","ids":["x"],"keep":true}`, `{"id":6,"do":"agenda","keep":[]}`, `{"id":7,"do":"confirm","question":"x"}`, `{"id":8,"do":"act","act":{"do":"tl-list"}}`} {
			h.note(key, []byte(line))
		}
	}
	if strings.Join(got, ", ") != "Studio: reply, Studio: shift take, Studio: free, Studio: agenda, Studio: confirm" {
		t.Errorf("%q", got)
	}
}
