package desk

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path"
	"regexp"
	"strings"
)

// Failed is why something did not work where there is no code of its own for it.
type Failed struct {
	// Code is "failed" or another word of the service, "late" when it did not
	// answer in time, or "lost" when the connection broke off.
	Code string
	// Reason is what went wrong, fit to be shown. It may be empty.
	Reason string
	// Maybe: it was asked for, and nobody knows whether it was done.
	Maybe bool
	// Noted: it is in the log already.
	Noted bool
	Err   error
}

func (e *Failed) Error() string {
	if e.Reason == "" {
		return e.Code
	}
	return e.Code + ": " + e.Reason
}
func (e *Failed) Unwrap() error { return e.Err }

// reasonMax is how much of a reason is shown.
const reasonMax = 160

var (
	control = regexp.MustCompile("\x1b\\[[0-9;?]*[A-Za-z]|[\x00-\x08\x0b-\x1f\x7f]")
	hide    = []struct {
		is *regexp.Regexp
		to string
	}{
		{regexp.MustCompile(`(?i)(?:[a-z]:)?[/\\](?:Users|home)[/\\][^/\\\s'"]+`), "~"},
		{regexp.MustCompile(`(?i)\b[a-z][a-z0-9+.-]*://[^\s'"<>)\]，。；、）]+`), "[url]"},
		{regexp.MustCompile(`(?i)\b((?:set-)?cookie|(?:proxy-)?authorization)(\s*[:=]\s*).+`), "$1$2[redacted]"},
		{regexp.MustCompile(`(?i)\b((?:[a-z]+[_-])*(?:api[_-]?key|token|secret|password|passwd|pwd))("?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)`), "$1$2[redacted]"},
		{regexp.MustCompile(`(?i)\bbearer\s+[\w.~+/=-]{8,}`), "bearer [redacted]"},
		{regexp.MustCompile(`\b(?:gh[pousr]_\w{8,}|github_pat_\w{8,}|sk-[\w-]{8,}|xox[a-z]-[\w-]{8,}|AKIA[0-9A-Z]{8,}|AIza[\w-]{8,}|eyJ[\w-]{8,}[\w.-]*)`), "[secret]"},
		{regexp.MustCompile(`(?i)[\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}`), "[email]"},
		{regexp.MustCompile(`\b(?:om|omt|oc|ou|on|cli|wxid)_[A-Za-z0-9]{6,}`), "[id]"},
		{regexp.MustCompile(`(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`), "[id]"},
		{regexp.MustCompile(`\b\d{1,3}(?:\.\d{1,3}){3}\b`), "[ip]"},
	}
	place  = regexp.MustCompile(`(^|[\s"'(=:,\[])((?:~|[A-Za-z]:)?(?:[/\\][^\s"'():,;/\\\]]+){2,})`)
	long   = regexp.MustCompile(`[A-Za-z0-9_+=-]{32,}`)
	number = regexp.MustCompile(`\d{9,}`)
	quoted = regexp.MustCompile("“[^”]*”|「[^」]*」|«[^»]*»|\"[^\"]*\"|'[^']*'|`[^`]*`")
)

// Plain is the text of an error as it may be shown: one line that is not too
// long, without keys, addresses and places on this computer. src/report.ts has
// the same rules for what an agent reports.
func Plain(text string) string {
	text = strings.TrimSpace(control.ReplaceAllString(text, ""))
	if i := strings.IndexByte(text, '{'); i >= 0 {
		var x any
		said := ""
		if json.NewDecoder(strings.NewReader(text[i:])).Decode(&x) == nil {
			said = message(x, 0)
		}
		text = strings.TrimSpace(strings.TrimRight(strings.TrimSpace(text[:i]), ":") + " " + said)
	}
	// Of what a program printed the last line says how it ended.
	if i := strings.LastIndexByte(text, '\n'); i >= 0 {
		text = text[i+1:]
	}
	text = strings.Join(strings.Fields(text), " ")
	for _, x := range hide {
		text = x.is.ReplaceAllString(text, x.to)
	}
	if home, err := os.UserHomeDir(); err == nil && len(home) > 1 {
		text = strings.ReplaceAll(text, home, "~")
	}
	text = place.ReplaceAllStringFunc(text, func(m string) string {
		x := place.FindStringSubmatch(m)
		return x[1] + path.Base(strings.ReplaceAll(x[2], "\\", "/"))
	})
	text = long.ReplaceAllStringFunc(text, func(m string) string {
		if strings.ContainsAny(m, "0123456789") {
			return "[secret]"
		}
		return m
	})
	text = number.ReplaceAllString(text, "[number]")
	if r := []rune(text); len(r) > reasonMax {
		text = strings.TrimSpace(string(r[:reasonMax])) + "…"
	}
	return text
}

// message is what an answer in JSON says went wrong.
func message(x any, depth int) string {
	m, ok := x.(map[string]any)
	if !ok || depth > 3 {
		return ""
	}
	for _, k := range []string{"message", "msg", "error", "detail", "reason"} {
		if s, ok := m[k].(string); ok && s != "" {
			return s
		}
		if s := message(m[k], depth+1); s != "" {
			return s
		}
	}
	return ""
}

// Unquoted is a reason for the log: what stands in quotes may be from a chat.
func Unquoted(reason string) string { return quoted.ReplaceAllString(reason, "[…]") }

// ReasonOf is what to show of any error under the words for it, "" for one that
// the words say already.
func ReasonOf(err error) string {
	var failed *Failed
	if errors.As(err, &failed) {
		return failed.Reason
	}
	var fault Fault
	var moved *Moved
	var unclear *Unclear
	if err == nil || errors.As(err, &fault) || errors.As(err, &moved) || errors.As(err, &unclear) || errors.Is(err, context.Canceled) {
		return ""
	}
	for _, known := range []error{ErrExpired, ErrReadOnly, ErrBlocked, ErrGone, ErrUnsure, ErrNoRex, ErrNever, ErrNotOwner, ErrPassword, ErrFile, ErrNewer, ErrKept, ErrHalfway} {
		if errors.Is(err, known) {
			return ""
		}
	}
	return Plain(err.Error())
}

// Changes tells whether what is asked of the service does something. Without an
// answer nobody knows then whether it was done, and a Mac keeps a record of what
// another one asked for.
func Changes(m map[string]any) bool {
	switch m["do"] {
	case "act", "confirm", "shift", "phone-edit":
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
