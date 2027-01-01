package main

import (
	"strings"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

func TestTrayNotice(t *testing.T) {
	n := desk.Notice{ID: "ask:second", Title: "Review", Text: strings.Repeat("文", 120), Buttons: true, Sound: true, Group: "group"}
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		hint := words.For(lang).Notify.ViewRequest
		got := trayNotice(n, hint)
		if hint == "" || !strings.HasPrefix(got.Text, hint) || !strings.HasSuffix(got.Text, n.Text) || got.Buttons || trayRequest(got.ID) != "second" {
			t.Errorf("%s: %+v", lang, got)
		}
		got.Text, got.Buttons = n.Text, true
		if got != n {
			t.Error("changed delivery options")
		}
	}
	for _, id := range []string{"asks", "ask:", "trial", "fault:ask:second", ""} {
		if trayRequest(id) != "" {
			t.Errorf("routed %q to a request", id)
		}
	}
	for _, n := range []desk.Notice{{ID: "ask:locked"}, {ID: "asks", Text: "Two requests"}, {ID: "trial", List: true}} {
		if trayNotice(n, "Click") != n {
			t.Errorf("changed a notice without buttons: %+v", n)
		}
	}
}
