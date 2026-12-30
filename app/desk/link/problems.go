package link

import (
	"context"
	"encoding/json"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Problems asks shikigami for what its sessions noted, after doing what the
// user clicked: "send" with ids or "all", "drop" with an id, "mode" with one.
// Like the anonymous count it needs no service.
func Problems(words ...string) (desk.Problems, error) {
	how, err := Installed()
	if err != nil {
		return desk.Problems{}, err
	}
	// GitHub is asked a few times for each one that is sent.
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	cmd := how.command(ctx, append([]string{"report", "--json"}, words...)...)
	cmd.Env = asUser(cmd.Env)
	b, err := cmd.Output()
	if err != nil {
		return desk.Problems{}, err // also a shikigami that cannot do this yet
	}
	return readProblems(b)
}

func readProblems(b []byte) (desk.Problems, error) {
	type draft struct {
		desk.Problem
		At int64
	}
	var x struct {
		Mode   string
		Drafts []draft
		Open   []string
		Failed int
	}
	if err := json.Unmarshal(b, &x); err != nil {
		return desk.Problems{}, err
	}
	out := desk.Problems{Mode: x.Mode, Open: x.Open, Failed: x.Failed}
	for _, d := range x.Drafts {
		d.Problem.At = time.UnixMilli(d.At)
		out.Drafts = append(out.Drafts, d.Problem)
	}
	return out, nil
}
