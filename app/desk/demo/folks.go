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
	d.mu.Lock()
	if d.s.Net != nil {
		x.Often = d.s.Net.Counted.Often
	}
	d.mu.Unlock()
	q := strings.ToLower(strings.TrimSpace(ask.Query))
	for _, k := range all {
		if k.In(ask.Circle) && strings.Contains(strings.ToLower(k.Name), q) {
			v := onPhone(k, "call", "mention", "title", "relation", "team")
			v.Seldom = k.Seldom && q == ""
			x.People = append(x.People, v)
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
	more := false
	x.Gist.Text = k.Gist.Text
	for _, i := range k.Moments {
		if strings.ContainsAny(i.Text, `"“”「」『』«»`) {
			continue
		}
		x.Moments = append(x.Moments, desk.Impression{Text: i.Text, Sure: i.Sure, Day: i.At.Local().Format("2006-01-02")})
	}
	for _, n := range k.Contacts {
		if !n.Old && (n.What == "phone" || n.What == "email") {
			x.Contacts = append(x.Contacts, desk.Number{What: n.What, Text: n.Text, Sure: n.Sure})
		}
	}
	for _, o := range k.Own {
		if o.What != "habit" && o.What != "birthday" {
			more = true
		} else if !o.Old {
			x.Own = append(x.Own, desk.Number{ID: o.ID, What: o.What, Text: o.Text, Sure: o.Sure, By: o.By, App: o.App, At: o.At})
		}
	}
	return desk.Card{Person: x, More: more}, nil
}
