package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// wecom is made up, as everything here. It is off until the user turns it on.
func wecom(now time.Time) *desk.Relay {
	return &desk.Relay{Installed: true, Looked: now}
}

// Relayed is what it looks like when messages come in, for tests and pictures.
func Relayed(now time.Time) *desk.Relay {
	ago := func(m int) time.Time { return now.Add(-time.Duration(m) * time.Minute) }
	return &desk.Relay{
		Installed: true, On: true, Looked: now, Found: "some",
		Groups: []desk.RelayGroup{{ID: "wg1", Name: "Build team", On: true}, {ID: "wg2", Name: "Lunch"}},
		Items: []desk.RelayItem{
			{ID: "wi1", Name: "Lin", At: ago(3), Draft: "It went out this morning.", Marked: "🤖 It went out this morning.", Lines: []desk.RelayLine{{ID: "l1", From: "Lin", Text: "Is the build out?", At: ago(3)}}},
			{ID: "wi2", Name: "Build team", Group: true, At: ago(8), Drafting: true, Lines: []desk.RelayLine{{ID: "l2", From: "Karl", Text: "Who has the notes?", At: ago(8)}}},
			{ID: "wi3", Name: "Mara", At: ago(20), Why: "unread", Lines: []desk.RelayLine{{ID: "l3", From: "Mara", Kind: "image", At: ago(20)}}},
		},
	}
}

func cloneRelay(x *desk.Relay) *desk.Relay {
	if x == nil {
		return nil
	}
	c := *x
	c.Groups, c.Items = slices.Clone(x.Groups), slices.Clone(x.Items)
	return &c
}

// relay carries out what is about WeCom. Nothing is read or opened.
func (d *Service) relay(a desk.Action) error {
	x := d.s.WeCom
	group := slices.IndexFunc(x.Groups, func(g desk.RelayGroup) bool { return g.ID == a.ID })
	item := slices.IndexFunc(x.Items, func(w desk.RelayItem) bool { return w.ID == a.ID })
	switch a.Do {
	case desk.RelayOn:
		x.On, x.Found = true, "none"
	case desk.RelayOff:
		x.On, x.Items = false, nil
	case desk.RelayLook:
		if x.On && len(x.Items) == 0 {
			d.s.WeCom = Relayed(d.Now())
			return nil
		}
		x.Looked = d.Now()
	case desk.RelayCover, desk.RelayUncover:
		if group < 0 {
			return errGone
		}
		x.Groups[group].On = a.Do == desk.RelayCover
	default:
		if item < 0 {
			return errGone
		}
		switch a.Do {
		case desk.RelayTake:
			x.Items[item].Copied = true
		case desk.RelayAgain:
			x.Items[item].Draft, x.Items[item].Marked, x.Items[item].Why, x.Items[item].Copied, x.Items[item].Drafting = "", "", "", false, true
		case desk.RelayDone:
			x.Items = slices.Delete(x.Items, item, item+1)
		}
	}
	return nil
}
