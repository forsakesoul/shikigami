package link

import (
	"context"
	"encoding/json"

	"github.com/leeguooooo/shikigami/app/desk"
)

func (c *Client) recall(ctx context.Context, m map[string]any, to any) error {
	m["do"] = "memory"
	got, err := c.call(ctx, m)
	if err != nil {
		return err
	}
	return json.Unmarshal(got.OK, to)
}

func (c *Client) Things(ctx context.Context, who string) (x desk.Things, err error) {
	err = c.recall(ctx, map[string]any{"who": who}, &x)
	return x, err
}

func (c *Client) Thing(ctx context.Context, id string) (x desk.Thing, err error) {
	err = c.recall(ctx, map[string]any{"matter": id}, &x)
	return x, err
}

func (c *Client) Around(ctx context.Context, kind, ref string) (x desk.Around, err error) {
	err = c.recall(ctx, map[string]any{"around": map[string]string{"kind": kind, "ref": ref}}, &x)
	return x, err
}

func (c *Client) Look(ctx context.Context, query string) (x desk.Hits, err error) {
	err = c.recall(ctx, map[string]any{"query": query, "map": true}, &x)
	return x, err
}

func (c *Client) Answer(ctx context.Context, query string) (x desk.Said, err error) {
	err = c.recall(ctx, map[string]any{"query": query, "answer": true}, &x)
	return x, err
}

func (c *Client) PhoneMatters(ctx context.Context, who, query string, from int) (x desk.Things, err error) {
	got, err := c.call(ctx, map[string]any{"do": "phone-memory", "key": who, "query": query, "from": from})
	if err != nil {
		return x, err
	}
	err = json.Unmarshal(got.OK, &x)
	return x, err
}
