package link

import (
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

func (c *Client) shows(t *testing.T, ok func(desk.Snapshot) bool) {
	t.Helper()
	ctx := within(t)
	for {
		if x, err := c.Load(ctx); err == nil && ok(x) {
			return
		}
		if ctx.Err() != nil {
			t.Fatal("never so")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestOlder(t *testing.T) {
	for v, want := range map[string]bool{"0.53.9": true, "v0.9.0": true, "0.70.99": true, "0.71.0": false, "0.100.0": false, "1.0.0": false, "zh": false, "": false, "0.70": false} {
		if desk.Older(v, "0.71.0") != want {
			t.Error(v)
		}
	}
}

// One that answers but is too old for the pages is renewed without asking.
func TestBehindRenews(t *testing.T) {
	c := prepare(t, "behind")
	c.Renews = func() bool { return true }
	c.Start()
	t.Cleanup(c.Close)
	c.shows(t, func(x desk.Snapshot) bool { return x.Version == "1.2.3" && x.Behind == desk.UpToDate })
}

// Where the user chose no updates by themselves, it waits for the click.
func TestBehindAsks(t *testing.T) {
	c := start(t, "behind")
	c.shows(t, func(x desk.Snapshot) bool { return x.Version == "0.53.9" && x.Behind == desk.Old })
	if _, err := c.Do(within(t), desk.Action{Do: desk.Renew}); err != nil {
		t.Fatal(err)
	}
	c.shows(t, func(x desk.Snapshot) bool { return x.Version == "1.2.3" && x.Behind == desk.UpToDate })
}

// An update that changes nothing is not tried again and again.
func TestBehindOnce(t *testing.T) {
	c := prepare(t, "stuck")
	c.Renews = func() bool { return true }
	c.Start()
	t.Cleanup(c.Close)
	c.shows(t, func(x desk.Snapshot) bool { return x.Behind == desk.NoNewer })
	c.mu.Lock()
	first := c.renewed
	c.mu.Unlock()
	time.Sleep(300 * time.Millisecond)
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.renewing || !c.renewed.Equal(first) {
		t.Error("tries again")
	}
}

// The user's click runs shikigami's own upgrade. That another one is under way
// is no failure.
func TestUpdate(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("a shell script plays shikigami")
	}
	dir := t.TempDir()
	c := New()
	for code, ok := range map[string]bool{"0": true, "75": true, "2": false} {
		c.Locate = func() (Command, error) {
			return Command{Args: []string{"/bin/sh", "-c", `echo "$0" >` + dir + `/did; exit ` + code}}, nil
		}
		if err := c.Update(within(t)); (err == nil) != ok {
			t.Errorf("exit %s: %v", code, err)
		}
		if b, _ := os.ReadFile(dir + "/did"); string(b) != "upgrade\n" {
			t.Errorf("ran %q", b)
		}
	}
}

func TestHome(t *testing.T) {
	c := New()
	c.Locate = func() (Command, error) {
		return Command{Env: []string{"SHIKIGAMI_HOME=/a", "SHIKIGAMI_HOME=/b"}}, nil
	}
	if got := c.Home(); got != "/b" {
		t.Error(got)
	}
	c.Locate = func() (Command, error) { return Command{Env: []string{"PATH=/bin"}}, nil }
	if home, _ := os.UserHomeDir(); c.Home() != filepath.Join(home, ".shikigami") {
		t.Error(c.Home())
	}
}

// Wants follows what the changelog says that the app needs.
func TestWants(t *testing.T) {
	b, err := os.ReadFile("../../CHANGELOG.md")
	if err != nil {
		t.Fatal(err)
	}
	needs := "0.0.0"
	for _, m := range regexp.MustCompile(`Needs shikigami (\d+\.\d+\.\d+)`).FindAllStringSubmatch(string(b), -1) {
		if desk.Older(needs, m[1]) {
			needs = m[1]
		}
	}
	if needs != Wants {
		t.Errorf("the changelog needs %s, the app wants %s", needs, Wants)
	}
}
