package desk

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPlain(t *testing.T) {
	home, _ := os.UserHomeDir()
	for in, want := range map[string]string{
		"  database\tis locked \n": "database is locked",
		"line one\nthe last line":  "the last line",
		"Lark says {\"code\":99991672,\"error\":{\"message\":\"no scope\"},\"token\":\"abc\"}": "Lark says no scope",
		"broken {\"code\":1,\"tok":                        "broken",
		"open " + filepath.Join(home, "a", "b.sqlite"):    "open b.sqlite",
		"open /Users/somebody/x/y.db: denied":             "open y.db: denied",
		"token=abcdef123 at https://example.com/x?y=z ok": "token=[redacted] at [url] ok",
		"from a.b@example.com with ou_1234567890":         "from [email] with [id]",
		"\x1b[31mred\x1b[0m":                              "red",
	} {
		if got := Plain(in); got != want {
			t.Errorf("%q: %q, not %q", in, got, want)
		}
	}
	if got := []rune(Plain(strings.Repeat("字 ", 500))); len(got) > reasonMax+1 {
		t.Error("too long:", len(got))
	}
	if got := Unquoted("no 「周报」 and “x” here"); got != "no […] and […] here" {
		t.Error(got)
	}
}

func TestReasonOf(t *testing.T) {
	for _, err := range []error{nil, ErrGone, Silent, fmt.Errorf("x: %w", ErrExpired), &Moved{"/a"}, &Failed{Code: "failed"}} {
		if got := ReasonOf(err); got != "" {
			t.Errorf("%v: %q", err, got)
		}
	}
	if got := ReasonOf(errors.New("disk full")); got != "disk full" {
		t.Error(got)
	}
}
