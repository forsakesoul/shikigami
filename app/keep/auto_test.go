package keep

import (
	"os"
	"path/filepath"
	"testing"
)

func TestAuto(t *testing.T) {
	dir := t.TempDir()
	a := Auto{Home: filepath.Join(dir, "s"), Old: filepath.Join(dir, "updater.json")}
	is := func(want bool, when string) {
		t.Helper()
		if a.On() != want {
			t.Errorf("%s: %v", when, !want)
		}
	}
	write := func(path, text string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	is(true, "nobody chose")
	write(a.Old, `{"lastCheck":"2026-12-29T10:00:00Z"}`)
	is(false, "turned off in the old app")
	write(a.Old, `{"automaticDownloads":true}`)
	is(true, "on in the old app")
	if err := a.Set(false); err != nil {
		t.Fatal(err)
	}
	is(false, "turned off")
	// As shikigami upgrade --auto on writes it.
	write(a.path(), "{\"auto\":true}\n")
	write(a.Old, "{}")
	is(true, "turned on by the command")
}

// Each choice leaves the others, and what a newer shikigami keeps there.
func TestPace(t *testing.T) {
	dir := t.TempDir()
	a := Auto{Home: dir, Old: filepath.Join(dir, "updater.json")}
	if a.Steady() || !a.Reopens() || !a.On() {
		t.Error("not as before for whoever never chose")
	}
	first := filepath.Join(dir, "update-first")
	for path, text := range map[string]string{a.path(): `{"auto":true,"later":"x"}`, first: ""} {
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for _, err := range []error{a.SetSteady(true), a.SetReopens(false), a.Set(false)} {
		if err != nil {
			t.Fatal(err)
		}
	}
	if !a.Steady() || a.Reopens() || a.On() || a.all()["later"] != "x" {
		t.Error(a.all())
	}
	if _, err := os.Stat(first); err == nil {
		t.Error("still goes first")
	}
}
