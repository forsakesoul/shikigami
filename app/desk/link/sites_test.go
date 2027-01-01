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

type purse struct {
	mu   sync.Mutex
	list []desk.Grant
}

func (p *purse) List() ([]desk.Grant, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.list), nil
}

func (p *purse) Keep(x desk.Grant) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.list = append(p.list, x)
	return nil
}

func (p *purse) Drop(ids []string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.list = slices.DeleteFunc(p.list, func(x desk.Grant) bool { return slices.Contains(ids, x.ID) })
	return nil
}

func (p *purse) Change(id string, to func(desk.Grant) desk.Grant) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i := range p.list {
		if p.list[i].ID == id {
			p.list[i] = to(p.list[i])
		}
	}
	return nil
}

// Where sessions may sign in is kept by the app, given after a proof, and
// forgotten when it is taken back.
func TestSites(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	p := &purse{list: []desk.Grant{{ID: "old", Project: "x", At: time.UnixMilli(1)}, {ID: "kept", Project: "x", At: time.UnixMilli(1)}}}
	c := New()
	c.Locate = func() (Command, error) { return Command{Args: []string{self}, Env: env("FAKE", "passes")}, nil }
	c.Grants = p
	asked, no := "", errors.New("canceled")
	c.ProveSite = func(at desk.LoginAsk, choice string) error { asked = at.Host + " " + choice; return no }
	c.Start()
	t.Cleanup(c.Close)
	ok := func() bool {
		l, _ := p.List()
		return len(l) == 1 && l[0].ID == "kept" && l[0].Last.Equal(time.UnixMilli(5000))
	}
	for end := time.Now().Add(10 * time.Second); !ok() && time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
	}
	if !ok() {
		t.Fatalf("%+v", p.list)
	}
	seen := desk.Ask{ID: "a1", Text: "sign in", Site: desk.LoginAsk{Login: desk.Login{Host: "a.example", Manager: "bitwarden", Item: "i", Name: "n"}, Project: "x"}}
	count := func() int { l, _ := p.List(); return len(l) }
	if err := c.Enter(within(t), seen, desk.SiteAlways, time.Time{}); !errors.Is(err, no) || asked != "a.example always" || count() != 1 {
		t.Fatal(err, asked)
	}
	no = nil
	if err := c.Enter(within(t), seen, desk.SiteOnce, time.Time{}); err != nil || count() != 1 {
		t.Fatal(err, "once is not kept")
	}
	if err := c.Enter(within(t), seen, desk.SiteAlways, time.Time{}); err != nil || count() != 2 {
		t.Fatal(err)
	}
	other := seen
	other.Text = "something else"
	if err := c.Enter(within(t), other, desk.SiteAlways, time.Time{}); !errors.Is(err, desk.ErrGone) {
		t.Fatal(err)
	}
	c.ProveSite = nil
	if err := c.Enter(within(t), seen, desk.SiteOnce, time.Time{}); !errors.Is(err, desk.ErrNotOwner) {
		t.Fatal(err)
	}
	c.Grants = nil
	if err := c.Enter(within(t), seen, desk.SiteOnce, time.Time{}); !errors.Is(err, desk.ErrReadOnly) {
		t.Fatal(err)
	}
}
