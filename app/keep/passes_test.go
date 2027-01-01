package keep

import (
	"errors"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

type drawer struct {
	b    []byte
	shut bool
}

func (d *drawer) Load() ([]byte, error) {
	if d.shut {
		return nil, errors.New("locked")
	}
	return d.b, nil
}

func (d *drawer) Save(b []byte) error {
	if d.shut {
		return errors.New("locked")
	}
	d.b = b
	return nil
}

func TestPasses(t *testing.T) {
	now := time.Date(2027, 1, 1, 9, 0, 0, 0, time.UTC)
	d := &drawer{}
	open := func() *Passes { return &Passes{Store: d, Now: func() time.Time { return now }} }
	count := func(p *Passes) int {
		list, err := p.List()
		if err != nil {
			t.Fatal(err)
		}
		return len(list)
	}
	p := open()
	for _, x := range []desk.Pass{{ID: "a", Until: now.Add(time.Hour)}, {ID: "b", Until: now.Add(48 * time.Hour)}} {
		if err := p.Keep(x); err != nil {
			t.Fatal(err)
		}
	}
	if count(p) != 2 || count(open()) != 2 {
		t.Fatal("not kept")
	}
	// What is put there while the app runs is not believed.
	kept := d.b
	d.b = []byte(`[{"id":"forged","until":"2027-01-05T00:00:00Z"}]`)
	if list, _ := p.List(); len(list) != 2 || list[0].ID != "a" {
		t.Fatalf("%+v", list)
	}
	d.b = kept
	if err := p.Drop([]string{"b"}); err != nil || count(p) != 1 || count(open()) != 1 {
		t.Fatal("still there")
	}
	now = now.Add(time.Hour)
	if count(p) != 0 {
		t.Fatal("holds after its time")
	}
	// A keychain that does not answer allows nothing new, and a yes taken back is gone all the same.
	now = now.Add(-time.Hour)
	d.shut = true
	if p.Keep(desk.Pass{ID: "c", Until: now.Add(time.Hour)}) == nil || count(p) != 1 {
		t.Fatal("counts without being kept")
	}
	if p.Drop([]string{"a"}) == nil || count(p) != 0 {
		t.Fatal("not dropped")
	}
	if _, err := open().List(); err == nil {
		t.Fatal("no word of the keychain")
	}
}

func TestGrants(t *testing.T) {
	now := time.Date(2027, 1, 1, 9, 0, 0, 0, time.UTC)
	p := &Grants{Store: &drawer{}, Now: func() time.Time { return now }}
	for _, x := range []desk.Grant{{ID: "always", At: now}, {ID: "today", At: now, Until: now.Add(time.Hour)}} {
		if err := p.Keep(x); err != nil {
			t.Fatal(err)
		}
	}
	ids := func() (out string) {
		list, _ := p.List()
		for _, x := range list {
			out += x.ID + " "
		}
		return out
	}
	now = now.Add(80 * 24 * time.Hour)
	if ids() != "always " {
		t.Fatal(ids())
	}
	if err := p.Change("always", func(g desk.Grant) desk.Grant { g.Last = now; return g }); err != nil {
		t.Fatal(err)
	}
	if err := p.Change("gone", func(g desk.Grant) desk.Grant { t.Error("there is none"); return g }); err != nil {
		t.Fatal(err)
	}
	now = now.Add(80 * 24 * time.Hour)
	if ids() != "always " {
		t.Fatal("use does not count")
	}
	now = now.Add(11 * 24 * time.Hour)
	if ids() != "" {
		t.Fatal("holds although nobody used it")
	}
}
