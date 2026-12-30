package view

import (
	"context"
	"errors"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestSlack(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	a, w := b.m.T.Apps, b.m.T.Apps.Join
	b.has(b.m.T.Net.Apps["slack"]+a.Beta, a.SlackOff)
	b.click(a.Connect + " Slack")
	b.has(w.Title, w.Channels, w.Make, w.User, w.App, w.Safe)
	put := func(field, key string) {
		t.Helper()
		x, ok := b.tt.AccessNamed(field)
		if !ok || !x.Password {
			t.Fatalf("%s shows what is pasted: %+v", field, x)
		}
		if err := b.tt.Click(field); err != nil {
			t.Fatal(err)
		}
		b.tt.Type(key)
		b.settle()
		for _, s := range b.tt.Texts() {
			if strings.Contains(s, key) {
				t.Errorf("%q shows the key", s)
			}
		}
	}
	// The wrong one is told, and the window stays.
	put("User OAuth Token", "xapp-1-fake")
	b.click(a.Connect)
	b.has(w.Title)
	b.m.joins.Set(nil)
	b.settle()
	b.click(a.Connect + " Slack")
	put("User OAuth Token", "xoxp-1-fake")
	b.click(a.Connect)
	if b.m.joins.Peek() != nil {
		t.Fatal("stays open")
	}
	b.has(a.On + " · " + a.SlackOn)
	if got := b.m.searched(); got[len(got)-1] != desk.Slack {
		t.Error("not among the apps to look in:", got)
	}
	// The other key later, and out again.
	b.click(a.Manage + " Slack")
	b.has(w.NotLive, w.CutSub)
	put("App-Level Token", "xapp-1-fake")
	b.click(w.Save)
	b.click(a.Manage + " Slack")
	b.has(w.Live, w.NoChannels)
	b.click(w.AddChannels)
	b.has(w.Title, w.User)
	if j := b.m.joins.Peek(); j == nil || !j.wide {
		t.Error("channels are not chosen:", j)
	}
	b.m.joins.Set(nil)
	b.settle()
	b.click(a.Manage + " Slack")
	b.click(w.Cut)
	b.has(w.OffTitle, w.Delete, w.DeleteIt)
	b.click(w.Close)
	b.has(a.SlackOff)
}

// An app with a name that this one does not know is not made up, and one whose
// events do not come says so.
func TestSlackStates(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	a := b.m.T.Apps
	set := func(c desk.Connection) {
		b.alter(func(s *desk.Snapshot) { s.Apps = []desk.Connection{s.Apps[0], c} })
		b.settle()
	}
	set(desk.Connection{App: desk.Slack, Connected: true, State: "ready", How: "looks every minute"})
	b.has(a.On+" · looks every minute", a.Manage)
	set(desk.Connection{App: desk.Slack, Connected: true, State: "signin", How: "signed out"})
	b.has(a.SignedOut, a.Connect) // not in the service's words, which name a command
	set(desk.Connection{App: desk.Slack, State: "signin", How: "a command"})
	b.has(a.SlackOff)
}

type noJoin struct{ desk.Service }

func (noJoin) Join(_ context.Context, _ desk.App, _, key string) (desk.Joined, error) {
	return desk.Joined{}, errors.New("no way with " + key)
}

// Whatever goes wrong, the key is not in what is said.
func TestSlackFails(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.m.svc = noJoin{b.m.svc}
	b.click(b.m.T.Apps.Connect + " Slack")
	if err := b.tt.Click("User OAuth Token"); err != nil {
		t.Fatal(err)
	}
	b.tt.Type("xoxp-1-fake")
	b.settle()
	b.click(b.m.T.Apps.Connect)
	b.has(b.m.T.Failed)
	for _, s := range b.tt.Texts() {
		if strings.Contains(s, "xoxp-1") {
			t.Errorf("%q", s)
		}
	}
}

// SHOTS=dir draws the window, to look at.
func TestSlackShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		b := open(t, demo.Normal, pageSettings)
		b.speak(lang)
		b.tt.Resize(1080, 800)
		shot := func(name string) {
			b.settle()
			f, err := os.Create(filepath.Join(dir, "slack-"+name+"-"+lang+".png"))
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			if err := png.Encode(f, b.tt.Image()); err != nil {
				t.Fatal(err)
			}
		}
		b.m.connect(desk.Slack)
		shot("connect")
		if _, err := b.d.Join(t.Context(), desk.Slack, "user", "xoxp-1-fake"); err != nil {
			t.Fatal(err)
		}
		b.settle()
		b.m.connect(desk.Slack)
		shot("manage")
	}
}
