package keep

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"os"
	"path/filepath"
	"time"
)

// Computers take a new version one after the other, so that a bad one can be
// taken back before it is everywhere. shikigami does the same for itself
// (src/auto-update.ts).
const (
	spread = 3 * time.Hour
	// behindMost is for releases that follow each other quickly.
	behindMost = 12 * time.Hour
)

// Turn is when this computer installs a new version of the app by itself.
type Turn struct {
	// File is where it is noted since when there is a newer version.
	File string
	// Home is shikigami's directory.
	Home string
	// Place is where this computer stands in the order, from 0 to 1.
	Place float64
}

// Place is always the same for one user of one computer.
func Place() float64 {
	host, _ := os.Hostname()
	home, _ := os.UserHomeDir()
	sum := sha256.Sum256([]byte(host + "\n" + home))
	return float64(binary.BigEndian.Uint32(sum[:])) / (1 << 32)
}

type seen struct {
	Version       string
	First, Behind time.Time
}

// Due is when it is this computer's turn to install a version that was just
// found. It may have passed.
func (t Turn) Due(version string, now time.Time) time.Time {
	// As shikigami upgrade --auto first leaves it.
	if _, err := os.Stat(filepath.Join(t.Home, "update-first")); err == nil {
		return now
	}
	var was seen
	if b, err := os.ReadFile(t.File); err == nil {
		_ = json.Unmarshal(b, &was)
	}
	is := was
	if is.Behind.IsZero() || is.Behind.After(now) {
		is.Behind = now
	}
	if is.Version != version || is.First.After(now) {
		is.Version, is.First = version, now
	}
	if is != was {
		if b, err := json.Marshal(is); err == nil {
			_ = os.WriteFile(t.File, append(b, '\n'), 0o644)
		}
	}
	due, most := is.First.Add(time.Duration(t.Place*float64(spread))), is.Behind.Add(behindMost)
	if most.Before(due) {
		return most
	}
	return due
}

// Over forgets it: there is nothing newer, or it is installed.
func (t Turn) Over() { _ = os.Remove(t.File) }
