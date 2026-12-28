package link

import (
	"context"
	"encoding/json"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Notices shows what the service wants to tell the user. Both are called in the
// order in which the service said it, and must not wait.
type Notices struct {
	Show func(desk.Notice)
	Take func(ids []string)
}

// Showed tells the service what became of a notification: shown, denied by the
// system, or failed. Until then it counts as not shown.
func (c *Client) Showed(id, how string) {
	ctx, cancel := context.WithTimeout(context.Background(), greetWithin)
	defer cancel()
	_, _ = c.call(ctx, map[string]any{"do": "notified", "notice": id, "how": how})
}

// Opened asks where a click on a notification leads. A chat or a session the
// service opens itself.
func (c *Client) Opened(ctx context.Context, id string) (w desk.Where, err error) {
	got, err := c.call(ctx, map[string]any{"do": "act", "act": desk.Action{Do: desk.NoticeOpen, ID: id}})
	if err == nil {
		err = json.Unmarshal(got.OK, &w)
	}
	return w, err
}
