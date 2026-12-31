package link

import (
	"context"
	"encoding/json"
	"regexp"
	"slices"
	"strings"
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
	cmd := how.command(ctx, more...)
	cmd.Env = append(asUser(cmd.Env), explains)
	b, err := cmd.Output()
	if err != nil {
		return desk.Stats{}, ended(ctx, err, word != "") // also a shikigami that does not count yet
	}
	return readStats(b)
}

// The explanation in words/stats.go is the second one. Shikigami takes a yes
// for no more than that. Raise it with the words, when src/stats.ts does.
const explains = "SHIKIGAMI_EXPLAINS=2"

// Shikigami lets no session say yes. This is a click of the user, also when a
// session started the app and its variables are still there. src/stats.ts has
// the same list.
var (
	ofSession  = regexp.MustCompile(`^(CLAUDECODE|CLAUDE_CODE_(MESSAGING_SOCKET|ENTRYPOINT)|AI_AGENT|GEMINI_CLI|OPENCODE|ANTIGRAVITY_.+|CURSOR_AGENT|CURSOR_REQUEST_ID|HERMES_SESSION_SOURCE|.+_(SESSION|THREAD|CONVERSATION)_ID)$`)
	ofTerminal = []string{"TERM_SESSION_ID", "ITERM_SESSION_ID", "XDG_SESSION_ID"}
)

func asUser(env []string) []string {
	return slices.DeleteFunc(slices.Clone(env), func(x string) bool {
		name, _, _ := strings.Cut(x, "=")
		return ofSession.MatchString(name) && !slices.Contains(ofTerminal, name)
	})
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
