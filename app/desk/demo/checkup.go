package demo

import (
	"context"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Checkup makes up a WeChat that holds up everything.
func (d *Service) Checkup(ctx context.Context, told func(desk.Checkup)) {
	c := desk.Checkup{Was: "mute", Waited: 20 * time.Second, At: string(desk.WeChat)}
	told(c)
	for _, f := range []desk.CheckedItem{
		{What: "program", Name: "0.92.0", State: "ok"}, {What: "update", State: "idle"}, {What: "app", Name: string(desk.DingTalk), State: "ready"},
		{What: "ai", Name: "Claude Code", State: "ready"}, {What: "app", Name: string(desk.WeChat), State: "mute"},
	} {
		if d.wait(ctx) != nil {
			return
		}
		c.Found = append(c.Found[:len(c.Found):len(c.Found)], f)
		told(c)
	}
}
