package view

import (
	"context"
	"encoding/json"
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
	var pages []string
	copy, _ := pasteboard(t, &pages)
	old, given := clip, ""
	clip = func(text string) { given = text; copy(text) }
	t.Cleanup(func() { clip = old })
	b := open(t, demo.Normal, pageSettings)
	a, w := b.m.T.Apps, b.m.T.Apps.Steps
	b.has(b.m.T.Net.Apps["slack"]+a.Beta, a.SlackOff)
	b.click(a.Connect + " Slack")
	b.click(w.Agree)
	b.click("example.com")
	b.click(w.Next)
	// The command is on the clipboard before Slack shows, and is no answer.
	if given != "/example 1" || len(pages) != 1 {
		t.Fatalf("copied %q, opened %v", given, pages)
	}
	if got := b.d.Asked(); got[len(got)-1] != "form" {
		t.Fatal(got)
	}
	// Another way to go on.
	b.click(a.See)
	b.has(w.Agree)
	b.m.steps.Set(nil)
	b.settle()

	if _, err := b.d.Join(t.Context(), desk.Slack, "done", ""); err != nil {
		t.Fatal(err)
	}
	b.settle()
	b.has(a.On + " · " + a.SlackOn)
	if got := b.m.searched(); got[len(got)-1] != desk.Slack {
		t.Error("not among the apps to look in:", got)
	}
	// More of it later, and out again.
	b.click(a.Manage + " Slack")
	b.click(a.SlackOn)
	if got := b.d.Asked(); got[len(got)-1] != "wide" {
		t.Fatal(got)
	}
	b.m.steps.Set(nil)
	b.settle()
	b.click(a.Manage + " Slack")
	b.click(w.Cut)
	b.has(a.SlackOff)
}

// Only pages and the app of Slack are opened, whatever a step says.
func TestOpens(t *testing.T) {
	for url, want := range map[string]bool{"https://example.com/": true, "slack://open": true, "slack://open?x": false, "file:///etc/hosts": false, "http://example.com": false} {
		if got := opens(&desk.Link{URL: url}); got != want {
			t.Errorf("%s: %v", url, got)
		}
	}
	if opens(nil) {
		t.Error("nothing to open")
	}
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
	set(desk.Connection{App: desk.Slack, State: "approval", How: "waits for an admin"})
	b.has("waits for an admin", a.Connect)
}

type noJoin struct{ desk.Service }

func (noJoin) Join(_ context.Context, _ desk.App, field, key string) (desk.Joined, error) {
	if field == "start" {
		return desk.Joined{Next: "key", Text: "a key", Ask: []desk.Blank{{Label: "Key", Secret: true}}}, nil
	}
	return desk.Joined{}, errors.New("no way with " + key)
}

// Whatever goes wrong, the key is not in what is said.
func TestSlackFails(t *testing.T) {
	b := open(t, demo.Normal, pageSettings)
	b.m.svc = noJoin{b.m.svc}
	b.click(b.m.T.Apps.Connect + " Slack")
	if err := b.tt.Click("Key"); err != nil {
		t.Fatal(err)
	}
	b.tt.Type("xoxp-1-fake")
	b.settle()
	b.click(b.m.T.Apps.Steps.Next)
	b.has(b.m.T.Failed)
	for _, s := range b.tt.Texts() {
		if strings.Contains(s, "xoxp-1") {
			t.Errorf("%q", s)
		}
	}
}

type oneStep struct {
	desk.Service
	step desk.Joined
}

func (x oneStep) Join(context.Context, desk.App, string, string) (desk.Joined, error) {
	return x.step, nil
}

// SHOTS=dir draws the steps in dir/steps.json, by language and name, to look at.
func TestStepShots(t *testing.T) {
	dir := os.Getenv("SHOTS")
	if dir == "" {
		t.Skip()
	}
	raw, err := os.ReadFile(filepath.Join(dir, "steps.json"))
	if err != nil {
		t.Skip(err)
	}
	var all map[string]map[string]desk.Joined
	if err := json.Unmarshal(raw, &all); err != nil {
		t.Fatal(err)
	}
	for lang, steps := range all {
		for name, step := range steps {
			b := open(t, demo.Normal, pageSettings)
			b.speak(lang)
			b.tt.Resize(1080, 800)
			b.m.svc = oneStep{b.m.svc, step}
			b.m.connect(desk.Slack)
			b.settle()
			b.settle()
			f, err := os.Create(filepath.Join(dir, name+"-"+lang+".png"))
			if err != nil {
				t.Fatal(err)
			}
			if err := png.Encode(f, b.tt.Image()); err != nil {
				t.Fatal(err)
			}
			_ = f.Close()
		}
	}
}
