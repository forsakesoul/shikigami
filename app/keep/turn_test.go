package keep

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestTurn(t *testing.T) {
	dir, at := t.TempDir(), time.Date(2026, 12, 30, 9, 0, 0, 0, time.UTC)
	turn := Turn{File: filepath.Join(dir, "turn.json"), Home: dir, Place: 0.5}
	is := func(version string, after, want time.Duration) {
		t.Helper()
		if got := turn.Due(version, at.Add(after)); !got.Equal(at.Add(want)) {
			t.Errorf("%s after %v: due after %v, not %v", version, after, got.Sub(at), want)
		}
	}
	is("1.1.0", 0, 90*time.Minute)
	is("1.1.0", time.Hour, 90*time.Minute) // also when the app was started again
	is("1.2.0", 2*time.Hour, 210*time.Minute)
	// With one release after the other it is not more than half a day behind.
	is("1.3.0", 11*time.Hour, 12*time.Hour)
	turn.Over()
	is("1.4.0", 20*time.Hour, 20*time.Hour+90*time.Minute)
	// A clock that was set back does not hold it up.
	is("1.4.0", 0, 90*time.Minute)

	if err := os.WriteFile(filepath.Join(dir, "update-first"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	is("1.5.0", 0, 0)
	if p := Place(); p < 0 || p >= 1 || p != Place() {
		t.Error(p)
	}
}
