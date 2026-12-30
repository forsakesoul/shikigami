package link

import (
	"context"
	"encoding/json"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Stats asks shikigami how the anonymous count stands, after telling it the
// user's word: "ok", "on", "off", or "" for none. Shikigami keeps it, and the
// service of the desk is not needed, so that no is no at any time.
func Stats(word string) (desk.Stats, error) {
	how, err := Installed()
	if err != nil {
		return desk.Stats{}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	more := []string{"stats", "--json"}
	if word != "" {
		more = append(more, word)
	}
	b, err := how.command(ctx, more...).Output()
	if err != nil {
		return desk.Stats{}, err // also a shikigami that does not count yet
	}
	return readStats(b)
}

func readStats(b []byte) (desk.Stats, error) {
	var x struct {
		desk.Stats
		At int64
	}
	err := json.Unmarshal(b, &x)
	if x.At > 0 {
		x.Stats.At = time.UnixMilli(x.At)
	}
	return x.Stats, err
}
