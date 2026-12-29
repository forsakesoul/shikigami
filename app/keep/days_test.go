package keep

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
)

type key struct{ b []byte }

func (k *key) Load() ([]byte, error) { return k.b, nil }
func (k *key) Save(b []byte) error   { k.b = b; return nil }

func TestDays(t *testing.T) {
	k, path := &key{}, filepath.Join(t.TempDir(), "in", "days")
	open := func() *Days { return &Days{Path: path, Key: k} }
	d := open()
	if _, ok := d.Load(""); ok {
		t.Fatal("something out of nothing")
	}
	for i := 1; i <= 20; i++ {
		d.Save(desk.Daily{Day: fmt.Sprintf("2026-12-%02d", i), Headline: "The payments are in", Days: map[string]int{"x": i}})
	}
	d.Save(desk.Daily{Day: "2026-12-10", Headline: "again", Today: "2026-12-21"})
	d = open()
	if x, ok := d.Load(""); !ok || x.Day != "2026-12-20" || x.Today != "2026-12-21" {
		t.Errorf("the latest: %+v", x)
	}
	if x, ok := d.Load("2026-12-10"); !ok || x.Headline != "again" {
		t.Errorf("a day: %+v", x)
	}
	if _, ok := d.Load("2026-12-03"); ok || len(d.list) != daysMax {
		t.Errorf("%d kept", len(d.list))
	}
	b, err := os.ReadFile(path)
	if err != nil || bytes.Contains(b, []byte("payments")) {
		t.Errorf("not locked: %v", err)
	}
	d.Clear()
	if _, ok := d.Load(""); ok || k.b != nil {
		t.Error("not forgotten")
	}
	if _, err := os.Stat(path); err == nil {
		t.Error("the file stayed")
	}
}
