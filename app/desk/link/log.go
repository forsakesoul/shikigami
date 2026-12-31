package link

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// logMax is how large the log gets. The older half goes then.
const logMax = 64 << 10

// Log is a file on this device with what went wrong: when, at what, the code
// and the reason. It has no names and nothing from a chat. shikigami doctor
// (src/platforms/oncall-doctor.ts) reads the first three.
type Log struct {
	Path string
	mu   sync.Mutex
}

// LogPath is beside the log of on-call.
func LogPath() string {
	dir := os.Getenv("SHIKIGAMI_HOME")
	if dir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		dir = filepath.Join(home, ".shikigami")
	}
	return filepath.Join(dir, "oncall", "app.log")
}

var odd = regexp.MustCompile(`[^\w:.-]+`)

// Add notes one. What cannot be written is left out.
func (l *Log) Add(what, code, reason string) {
	if l == nil || l.Path == "" {
		return
	}
	word := func(s string) string { return odd.ReplaceAllString(s, "-") }
	line := fmt.Appendf(nil, "%s %s %s", time.Now().Format(time.RFC3339), word(what), word(code))
	if reason = desk.Unquoted(desk.Plain(reason)); reason != "" {
		line = append(append(line, ' '), reason...)
	}
	line = append(line, '\n')
	l.mu.Lock()
	defer l.mu.Unlock()
	if os.MkdirAll(filepath.Dir(l.Path), 0o700) != nil {
		return
	}
	if at, err := os.Stat(l.Path); err == nil && at.Size()+int64(len(line)) > logMax {
		old, err := os.ReadFile(l.Path)
		if err != nil {
			return
		}
		old = old[len(old)-min(len(old), logMax/2):]
		old = old[bytes.IndexByte(old, '\n')+1:]
		if os.WriteFile(l.Path+".tmp", append(old, line...), 0o600) == nil {
			_ = os.Rename(l.Path+".tmp", l.Path)
		}
		return
	}
	f, err := os.OpenFile(l.Path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	_, _ = f.Write(line)
	_ = f.Close()
}

// App notes an error of the app itself. Those of the service are there already.
func (l *Log) App(err error) {
	var failed *desk.Failed
	code := "error"
	if errors.As(err, &failed) {
		if failed.Noted {
			return
		}
		code = failed.Code
	}
	if reason := desk.ReasonOf(err); reason != "" || code != "error" {
		l.Add("app", code, reason)
	}
}

// noted is a call of the service that went wrong. Its reason comes without the
// names that shikigami knows; one from before that sends none, and then only
// the code is noted.
func (l *Log) noted(m map[string]any, got answer, err error) {
	if err == nil || errors.Is(err, context.Canceled) {
		return
	}
	code := got.Error
	var failed *desk.Failed
	var fault desk.Fault
	switch {
	case errors.As(err, &failed):
		failed.Noted, code = true, failed.Code
	case code != "":
	case errors.As(err, &fault):
		if !changes(m) { // the page says so, for as long as it lasts
			return
		}
		code = string(fault)
	default:
		code = "error"
	}
	l.Add(named(m), code, got.Note)
}

// named is what was asked for, never of whom.
func named(m map[string]any) string {
	what, _ := m["do"].(string)
	switch a := m["act"].(type) {
	case desk.Action:
		return what + ":" + string(a.Do)
	}
	if step, ok := m["step"].(string); ok {
		return what + ":" + step
	}
	return what
}

// changes tells whether what is asked for does something. Without an answer
// nobody knows then whether it was done.
func changes(m map[string]any) bool {
	switch m["do"] {
	case "act", "confirm", "shift":
		return true
	case "join":
		return m["step"] != "where"
	case "free":
		return m["keep"] == true
	case "agenda":
		return m["keep"] != nil
	}
	return false
}

// unanswered is what became of a call that was sent and got no answer.
func unanswered(m map[string]any, err error) error {
	switch {
	case errors.Is(err, errClosed):
		return &desk.Failed{Code: "lost", Maybe: changes(m), Err: err}
	case errors.Is(err, context.DeadlineExceeded):
		return &desk.Failed{Code: "late", Maybe: changes(m), Err: err}
	}
	return err
}
