package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk/link"
)

func TestOnCallHasTheAppAsItsParent(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the login item is one of macOS")
	}
	out := filepath.Join(t.TempDir(), "out")
	how := link.Command{Args: []string{"/bin/sh", "-c", `echo "$PPID $*" >"$OUT"; exit 3`, "sh"}, Env: append(os.Environ(), "OUT="+out)}
	if code := runAsParent(how, "lark", "oncall", "serve"); code != 3 {
		t.Fatalf("exit code %d", code)
	}
	b, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	if want := strconv.Itoa(os.Getpid()) + " lark oncall serve\n"; string(b) != want {
		t.Fatalf("got %q, want %q", b, want)
	}
	if code := runAsParent(link.Command{Args: []string{"/nowhere/at/all"}}, "x"); code != 1 {
		t.Fatalf("exit code %d of a program that is not there", code)
	}
}
