package demo

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Hand sets the note for a leave; all of it is made up.
func (d *Service) Hand(x *desk.Handover) {
	d.mu.Lock()
	d.fill()
	d.s.Handover = x
	d.mu.Unlock()
	d.changed()
}

func cloneHandover(x *desk.Handover) *desk.Handover {
	if x == nil {
		return nil
	}
	c := *x
	c.Rest, c.People = slices.Clone(x.Rest), slices.Clone(x.People)
	for i := range c.People {
		c.People[i].Pieces = slices.Clone(c.People[i].Pieces)
	}
	return &c
}

// noteOf is the text for one person, in short.
func (d *Service) noteOf(id string) string {
	if d.s.Handover == nil {
		return ""
	}
	for _, p := range d.s.Handover.People {
		if p.ID == id {
			var out []string
			for _, x := range p.Pieces {
				out = append(out, x.Title)
			}
			return strings.Join(out, "\n")
		}
	}
	return ""
}

func (d *Service) hand(a desk.Action) error {
	x := cloneHandover(d.s.Handover)
	if x == nil {
		return errGone
	}
	if a.Do == desk.HandSend {
		i := slices.IndexFunc(x.People, func(p desk.Portion) bool { return p.ID == a.ID })
		if i < 0 {
			return errGone
		}
		x.People[i].Sent = time.Now()
		d.s.Handover = x
		return nil
	}
	if a.Do == desk.HandMake {
		x.State = "making"
		d.s.Handover = x
		return nil
	}
	at := func(l []desk.Piece) int { return slices.IndexFunc(l, func(p desk.Piece) bool { return p.ID == a.ID }) }
	lists := []*[]desk.Piece{&x.Rest}
	for i := range x.People {
		lists = append(lists, &x.People[i].Pieces)
	}
	for _, l := range lists {
		i := at(*l)
		if i < 0 {
			continue
		}
		p := (*l)[i]
		if a.Do == desk.HandEdit {
			var e struct{ Title, Stands, May, Links string }
			if json.Unmarshal([]byte(a.Text), &e) != nil {
				return errGone
			}
			p.Title, p.Stands, p.May, p.Links = e.Title, e.Stands, e.May, strings.Fields(e.Links)
			(*l)[i] = p
			d.s.Handover = x
			return nil
		}
		*l = slices.Delete(*l, i, i+1)
		p.Unclear = false
		if a.Text == "" {
			x.Rest = append(x.Rest, p)
		} else if j := slices.IndexFunc(x.People, func(y desk.Portion) bool { return y.ID == a.Text }); j >= 0 {
			x.People[j].Pieces = append(x.People[j].Pieces, p)
		} else if k := slices.IndexFunc(x.Choices, func(h desk.Heir) bool { return h.ID == a.Text }); k >= 0 {
			x.People = append(x.People, desk.Portion{Heir: x.Choices[k], Pieces: []desk.Piece{p}})
		}
		x.People = slices.DeleteFunc(x.People, func(y desk.Portion) bool { return len(y.Pieces) == 0 })
		d.s.Handover = x
		return nil
	}
	return errGone
}
