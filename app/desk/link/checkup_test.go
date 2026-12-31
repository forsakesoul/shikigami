package link

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

func checked(t *testing.T, c *Client) (x desk.Checkup) {
	c.Checkup(within(t), func(got desk.Checkup) { x = got })
	return x
}

// It says where it stood still, and starts without that app until it is asked not to.
func TestStuckAtAnApp(t *testing.T) {
	c := prepare(t, "hangs")
	c.Greet = time.Second
	c.Start()
	t.Cleanup(c.Close)
	if _, err := c.Load(within(t)); !errors.Is(err, desk.Silent) {
		t.Fatal(err)
	}
	x := checked(t, c)
	want := []desk.CheckedItem{{What: "program", Name: "1.2.3", State: "ok"}, {What: "update", State: "idle"}, {What: "app", Name: "dingtalk", State: "ready"}}
	if x.Was != "mute" || x.At != "wechat" || x.Waited != time.Second || !slices.Equal(x.Found, want) {
		t.Errorf("%+v", x)
	}
	if _, err := c.Do(within(t), desk.Action{Do: desk.Skip, App: desk.WeChat}); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Load(within(t)); err != nil {
		t.Fatal("does not start without it:", err)
	}
	if _, err := c.Do(within(t), desk.Action{Do: desk.Unskip, App: desk.WeChat}); err != nil {
		t.Fatal(err)
	}
	for until := time.Now().Add(15 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		c.mu.Lock()
		at := c.last
		c.mu.Unlock()
		if at.At == "wechat" && at.Was == "mute" && len(c.skipped) == 0 {
			break
		}
		if time.Now().After(until) {
			t.Fatalf("%+v", at)
		}
	}
}

func TestQuitsAtOnce(t *testing.T) {
	c := start(t, "quits")
	if _, err := c.Load(within(t)); !errors.Is(err, desk.Silent) {
		t.Fatal("it named a step, so it is not too old:", err)
	}
	x := checked(t, c)
	if x.Was != "ended" || x.Exit != 7 || x.At != "data" || x.Found[len(x.Found)-1] != (desk.CheckedItem{What: "data", State: "mute"}) {
		t.Errorf("%+v", x)
	}
}

// What it cannot say is not made up.
func TestNothingKnown(t *testing.T) {
	c := start(t, "broken")
	_, _ = c.Load(within(t))
	if x := checked(t, c); x.At != "" || !slices.Equal(x.Found, []desk.CheckedItem{{What: "program", State: "bad"}}) {
		t.Errorf("%+v", x)
	}
	for said, want := range map[string]string{"shikigami 0.91.0\n": "0.91.0", "/home/somebody: not found": "", "": ""} {
		if got := version(said); got != want {
			t.Errorf("%q: %q", said, got)
		}
	}
}
