package main

import (
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// The Windows tray drops actions and may truncate the end of the body.
func trayNotice(n desk.Notice, hint string) desk.Notice {
	if n.Buttons {
		n.Buttons = false
		if n.Text != "" {
			hint += " · " + n.Text
		}
		n.Text = hint
	}
	return n
}

// Only individual requests have this ID (oncall-ask.ts). The summary
// "asks" belongs on Home, never on an arbitrary waiting request.
func trayRequest(id string) string {
	ask, ok := strings.CutPrefix(id, "ask:")
	if !ok {
		return ""
	}
	return ask
}
