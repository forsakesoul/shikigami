package demo

import (
	"context"
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// onPhone is somebody as a phone gets them, like src/platforms/lark/folks.ts.
func onPhone(k desk.Known, kinds ...string) desk.Known {
	x := desk.Known{ID: k.ID, Name: k.Name, Talk: k.Talk, Groups: k.Groups, Left: k.Left}
	for _, side := range k.Sides {
		y := desk.Side{Circle: side.Circle, App: side.App, Key: side.Key, Name: side.Name}
		for _, p := range side.Parts {
			if slices.Contains(kinds, p.What) {
				y.Parts = append(y.Parts, p)
			}
		}
		x.Sides = append(x.Sides, y)
	}
	return x
}

func (d *Service) known(ctx context.Context) ([]desk.Known, error) {
	if err := d.wait(ctx); err != nil {
		return nil, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.scene == Failed {
		return nil, ErrDown
	}
	d.fill()
	if d.s.Net == nil {
		return nil, nil
	}
	return cloneNet(d.s.Net).People, nil
}

func (d *Service) Folks(ctx context.Context, ask desk.FolksAsk) (desk.Folks, error) {
	all, err := d.known(ctx)
	if err != nil {
		return desk.Folks{}, err
	}
	var x desk.Folks
	q := strings.ToLower(strings.TrimSpace(ask.Query))
	for _, k := range all {
		if k.In(ask.Circle) && strings.Contains(strings.ToLower(k.Name), q) {
			x.People = append(x.People, onPhone(k, "call", "mention", "title", "relation"))
		}
	}
	slices.SortStableFunc(x.People, func(a, b desk.Known) int { return turn(a) - turn(b) })
	x.Total = len(x.People)
	from := min(max(0, ask.From), x.Total)
	x.People = x.People[from:min(from+50, x.Total)]
	return x, nil
}

// turn puts who left last, and who is talked with often first.
func turn(k desk.Known) int {
	switch {
	case k.Left != "":
		return 5
	case k.Talk == nil:
		return 3
	}
	return k.Talk.Ring
}

func (d *Service) Card(ctx context.Context, id string) (desk.Card, error) {
	all, err := d.known(ctx)
	if err != nil {
		return desk.Card{}, err
	}
	i := slices.IndexFunc(all, func(k desk.Known) bool { return k.ID == id })
	if i < 0 {
		return desk.Card{}, desk.ErrGone
	}
	k := all[i]
	x := onPhone(k, "call", "mention", "title", "relation", "team", "boss", "city", "office", "near", "tone", "met", "about", "pron")
	x.Zone, x.ZoneGuess = k.Zone, k.ZoneGuess
	for i := range x.Sides {
		x.Sides[i].Duties = k.Sides[i].Duties
	}
	more := k.Gist.Text != "" || len(k.Moments)+len(k.Contacts) > 0
	for _, o := range k.Own {
		if o.What != "habit" {
			more = true
		} else if !o.Old {
			x.Own = append(x.Own, desk.Number{ID: o.ID, What: o.What, Text: o.Text, Sure: o.Sure, By: o.By, App: o.App, At: o.At})
		}
	}
	return desk.Card{Person: x, More: more}, nil
}
