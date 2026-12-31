package owner

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Where nobody can be asked the answer is no. Nothing shows on the screen.
func TestNobodyThere(t *testing.T) {
	if !Can {
		t.Skip("not on this system")
	}
	done := make(chan bool, 1)
	go func() { done <- ask(t.Context(), "run a test", false) }()
	select {
	case yes := <-done:
		if yes {
			t.Error("a yes from nobody")
		}
	case <-time.After(20 * time.Second):
		t.Fatal("no answer")
	}
}

func TestNoProof(t *testing.T) {
	over, end := context.WithCancel(t.Context())
	end()
	if err := Prove(over, "run a test"); !errors.Is(err, desk.ErrNotOwner) {
		t.Error(err)
	}
	if err := Prove(t.Context(), ""); !errors.Is(err, desk.ErrNotOwner) {
		t.Error("asks without saying what for: ", err)
	}
	one.Lock()
	defer one.Unlock()
	if err := Prove(t.Context(), "run a test"); !errors.Is(err, desk.ErrNotOwner) {
		t.Error("two questions at once: ", err)
	}
}
