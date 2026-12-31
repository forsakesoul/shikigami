package link

import (
	"errors"
	"os"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

type pocket struct {
	mu   sync.Mutex
	list []desk.Pass
	shut bool
}

func (p *pocket) List() ([]desk.Pass, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.list), nil
}

func (p *pocket) Keep(x desk.Pass) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.shut {
		return errors.New("locked")
	}
	p.list = append(p.list, x)
	return nil
}

func (p *pocket) Drop(ids []string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.list = slices.DeleteFunc(p.list, func(x desk.Pass) bool { return slices.Contains(ids, x.ID) })
	return nil
}

func (p *pocket) ids() (out []string) {
	list, _ := p.List()
	for _, x := range list {
		out = append(out, x.ID)
	}
	return out
}

// The app keeps what the user agreed to, says it when the service starts, and
// forgets what they took back.
func TestPasses(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	p := &pocket{list: []desk.Pass{{ID: "old", Project: "x", Text: "y", At: time.UnixMilli(1), Until: time.UnixMilli(2)}}}
	c := New()
	c.Locate = func() (Command, error) { return Command{Args: []string{self}, Env: env("FAKE", "passes")}, nil }
	c.Passes = p
	told, asked := errors.New("canceled"), ""
	c.Prove = func(project, work string) error { asked = project + ": " + work; return told }
	c.Start()
	t.Cleanup(c.Close)
	for end := time.Now().Add(10 * time.Second); len(p.ids()) > 0 && time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
	}
	if got := p.ids(); len(got) > 0 { // the stand-in takes back "old" once it has heard of it
		t.Fatal("not told, or not forgotten: ", got)
	}
	seen := desk.Ask{ID: "a1", Text: "deploy 1.4", Same: desk.Routine{Project: "x", Text: "deploy it"}}
	until := time.Date(2027, 1, 2, 0, 0, 0, 0, time.UTC)
	// A click alone is no yes.
	if err := c.Share(within(t), seen, "deploy", until); !errors.Is(err, told) || asked != "x: deploy" || len(p.ids()) > 0 {
		t.Fatal(err, asked, p.ids())
	}
	prove := c.Prove
	c.Prove = nil
	if err := c.Share(within(t), seen, "deploy", until); !errors.Is(err, desk.ErrNotOwner) || len(p.ids()) > 0 {
		t.Fatal(err)
	}
	c.Prove, told = prove, nil
	if err := c.Share(within(t), seen, "deploy", until); err != nil {
		t.Fatal(err)
	}
	if list, _ := p.List(); len(list) != 1 || list[0].ID != "new" || list[0].Text != "deploy" || !list[0].Until.Equal(until) {
		t.Errorf("%+v", list)
	}
	if err := c.Share(within(t), seen, "delete", until); !errors.Is(err, desk.ErrNever) {
		t.Error(err)
	}
	p.shut = true
	if c.Share(within(t), seen, "deploy", until) == nil {
		t.Error("counts without being kept")
	}
	c.Passes = nil
	if err := c.Share(within(t), seen, "deploy", until); !errors.Is(err, desk.ErrReadOnly) {
		t.Error(err)
	}
}
