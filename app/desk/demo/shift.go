package demo

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"github.com/leeguooooo/shikigami/app/desk"
)

// shift is where moving on-call to another Mac stands, as in shift.ts.
type shift struct {
	given  covered
	moving *desk.Moving
	took   []string
	void   []string
}

type covered struct {
	All   bool
	Chats []desk.Chat
}

func (d *Service) shifts(c desk.Snapshot) []desk.Shift {
	on := !c.Paused && !c.Trial && (c.All || slices.ContainsFunc(c.Chats, func(x desk.Chat) bool { return x.App == desk.Lark && x.State == desk.Covered }))
	x := desk.Shift{App: desk.Lark, Who: "me", On: on, Mac: d.Mac, Can: !c.Trial, Groups: d.Groups, Took: slices.Clone(d.shift.took), Moving: d.shift.moving}
	if on {
		x.Scope = scope(c.All, c.Chats)
	} else if x.Moving != nil {
		x.Scope = scope(d.shift.given.All, d.shift.given.Chats)
	}
	return []desk.Shift{x}
}

func scope(all bool, chats []desk.Chat) json.RawMessage {
	r := desk.Reach{All: all}
	for _, c := range chats {
		x := struct{ Chat, Name string }{c.ID, c.Name}
		switch {
		case c.App != desk.Lark:
		case c.State == desk.Covered:
			r.Targets = append(r.Targets, x)
		case c.State == desk.Off:
			r.Off = append(r.Off, x)
		}
	}
	b, _ := json.Marshal(r)
	return b
}

// Shift is one step. OnStep can refuse it before it is done, and OnStepped
// lose the answer after.
func (d *Service) Shift(ctx context.Context, s desk.ShiftStep) (r desk.ShiftDone, err error) {
	if err := d.wait(ctx); err != nil {
		return r, err
	}
	if d.OnStep != nil {
		if err := d.OnStep(s); err != nil {
			return r, err
		}
	}
	d.mu.Lock()
	d.fill()
	x := &d.shift
	begin := func(c covered) {
		d.s.All, d.s.Paused = d.s.All || c.All, false
		for _, k := range c.Chats {
			d.s.Chats = append(slices.DeleteFunc(d.s.Chats, func(o desk.Chat) bool { return o.ID == k.ID }), k)
		}
		x.moving = nil
	}
	switch s.Do {
	case "give":
		if x.moving == nil || x.moving.ID != s.ID {
			if !d.shifts(d.s)[0].On {
				err = errors.New("failed")
				break
			}
			x.given = covered{All: d.s.All, Chats: slices.Clone(d.s.Chats)}
			x.moving = &desk.Moving{ID: s.ID, To: *s.To, At: d.Now()}
			d.s.All, d.s.WeChatAll, d.s.Chats = false, false, nil
		}
		r.Cover, _ = json.Marshal(x.given)
	case "take":
		if slices.Contains(x.void, s.ID) || d.s.Trial {
			err = errors.New("failed")
		} else if !slices.Contains(x.took, s.ID) {
			var c covered
			_ = json.Unmarshal(s.Cover, &c)
			begin(c)
			x.took = append([]string{s.ID}, x.took...)
			r.Missing = d.Missing
		}
	case "void":
		if r.Took = slices.Contains(x.took, s.ID); !r.Took {
			x.void = append(x.void, s.ID)
		}
	case "back":
		if x.moving != nil && x.moving.ID == s.ID {
			begin(x.given)
		}
	case "done":
		x.moving = nil
	case "alone":
		r2, ok := desk.Shift{Scope: s.Cover}.Reach()
		if !ok || d.s.Trial {
			err = errors.New("failed")
			break
		}
		c := covered{All: r2.All}
		for _, k := range r2.Targets {
			c.Chats = append(c.Chats, desk.Chat{ID: k.Chat, Name: k.Name, App: desk.Lark, State: desk.Covered})
		}
		for _, k := range r2.Off {
			c.Chats = append(c.Chats, desk.Chat{ID: k.Chat, Name: k.Name, App: desk.Lark, State: desk.Off})
		}
		begin(c)
		r.Missing = d.Missing
	}
	d.mu.Unlock()
	d.changed()
	if err == nil && d.OnStepped != nil {
		err = d.OnStepped(s)
	}
	return r, err
}
