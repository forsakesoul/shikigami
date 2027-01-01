package demo

import (
	"context"
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// wordsOf are the words of the matters beside their topics: a number, and what
// tables are made for.
var wordsOf = map[string][2]string{
	"zh-Hans": {"流水单号", "报表"}, "en": {"payment number", "tables"}, "ja": {"入金番号", "帳票"}, "es": {"número de pago", "tablas"},
}

func (d *Service) tied(t desk.Thing) (out []desk.Tie) {
	r, w := reports[d.lang], wordsOf[d.lang]
	type word struct{ kind, name, why string }
	topic := func(m int) word { return word{"word", r.matters[m][1], "topic"} }
	given := func(i int) word { return word{"word", w[i], "given"} }
	for _, x := range map[string][]word{
		"t1": {topic(0), given(0), {"project", "ledger", "project"}}, "t2": {topic(0), given(0)}, "t3": {topic(1), given(1), {"project", "starmap", "project"}},
		"t4": {topic(4), {"project", "starmap", "project"}}, "t5": {topic(7), {"project", "starmap", "project"}}, "t6": {topic(2), given(1)},
	}[t.ID] {
		ref := "work:" + x.name
		if d.over["no:"+ref] || d.over["cut:"+t.ID+x.kind+ref] {
			continue
		}
		if n := d.called["word:"+ref]; n != "" {
			x.name, ref = n, "work:"+n
		}
		if d.over["no:"+ref] || slices.ContainsFunc(out, func(l desk.Tie) bool { return l.Ref == ref }) {
			continue
		}
		out = append(out, desk.Tie{Kind: x.kind, Ref: ref, ID: ref, Name: x.name, At: t.To, Why: x.why})
	}
	return out
}

func (d *Service) Around(ctx context.Context, kind, ref string) (desk.Around, error) {
	return d.around(ctx, kind, ref, false)
}

func (d *Service) around(ctx context.Context, kind, ref string, phone bool) (desk.Around, error) {
	all, err := d.recall(ctx)
	if err != nil {
		return desk.Around{}, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if n := d.called["word:"+ref]; n != "" {
		ref = "work:" + n
	}
	ties := map[string][]desk.Tie{}
	in := map[string][]desk.Thing{}
	for _, t := range all {
		ties[t.ID] = append(slices.Clone(t.Links), d.tied(t)...)
		if phone {
			ties[t.ID] = slices.DeleteFunc(ties[t.ID], func(l desk.Tie) bool { return l.Kind != "person" && l.Kind != "word" && l.Kind != "project" })
		}
		for _, l := range ties[t.ID] {
			in[l.Kind+l.Ref] = append(in[l.Kind+l.Ref], t)
		}
	}
	matter := func(t desk.Thing) desk.Mote {
		return desk.Mote{Kind: "matter", Ref: t.ID, ID: t.ID, Name: t.Title, N: 1, Line: t.Outcome, State: t.State, Waits: t.Waits, At: desk.Moment{Time: t.To}, Origins: t.Origins}
	}
	thing := func(l desk.Tie) desk.Mote {
		x := desk.Mote{Kind: l.Kind, Ref: l.Ref, ID: l.ID, Name: l.Name, N: len(in[l.Kind+l.Ref]), At: desk.Moment{Time: l.At}}
		switch l.Kind {
		case "person":
			for _, t := range in[l.Kind+l.Ref] {
				for _, o := range t.Origins {
					if !slices.ContainsFunc(x.Origins, func(y desk.Whence) bool { return y.Kind == o.Kind && y.Ref == o.Ref }) {
						x.Origins = append(x.Origins, o)
					}
				}
			}
			x.Origins = x.Origins[:min(3, len(x.Origins))]
		case "word", "project":
			x.Origins = reported(in[l.Kind+l.Ref][0])
		default:
			x.Origins = []desk.Whence{d.origin(l)}
		}
		return x
	}
	out := desk.Around{}
	for k := range d.over {
		if word, ok := strings.CutPrefix(k, "no:work:"); ok && d.over[k] {
			out.Dropped = append(out.Dropped, desk.Term{Ref: "work:" + word, Name: word})
		}
	}
	near := func(x desk.Mote, b desk.Bond) {
		x.Tie, x.Close = b, 1-float32(len(out.Near))*.1
		out.Near = append(out.Near, x)
	}
	switch kind {
	case "":
		out.Centre = &desk.Mote{Kind: "matter", N: len(all)}
		if phone {
			out.Centre.Kind = "home"
		}
		for _, open := range []bool{true, false} {
			for _, t := range all {
				if (t.State != "done" && !t.Quiet) == open {
					near(matter(t), desk.Bond{Why: "recent", At: desk.Moment{Time: t.To}})
				}
			}
		}
		if n := len(out.Near); n > 5 {
			out.Rest, out.More, out.Near = out.Near[5:], n-5, out.Near[:5:5]
		}
	case "matter":
		i := slices.IndexFunc(all, func(t desk.Thing) bool { return t.ID == ref })
		if i < 0 {
			return desk.Around{}, errGone
		}
		x := matter(all[i])
		out.Centre = &x
		for _, l := range ties[ref] {
			b := desk.Bond{Why: l.Why, At: desk.Moment{Time: l.At}}
			if len(out.Near) == 8 {
				y := thing(l)
				y.Tie = b
				out.Rest, out.More = append(out.Rest, y), out.More+1
				continue
			}
			near(thing(l), b)
		}
	default:
		together, order := map[string]int{}, []desk.Tie{}
		for _, t := range all {
			for _, l := range ties[t.ID] {
				if l.Kind == kind && (l.Ref == ref || l.ID == ref) {
					if out.Centre == nil {
						x := thing(l)
						out.Centre = &x
					}
					near(matter(t), desk.Bond{Why: l.Why, At: desk.Moment{Time: t.To}})
					for _, o := range ties[t.ID] {
						if o.Kind+o.Ref != l.Kind+l.Ref {
							if together[o.Kind+o.Ref]++; together[o.Kind+o.Ref] == 2 {
								order = append(order, o)
							}
						}
					}
				}
			}
		}
		if out.Centre == nil {
			return desk.Around{}, errGone
		}
		for _, o := range order {
			if kind == "person" && (o.Kind == "word" || o.Kind == "project") {
				continue
			}
			near(thing(o), desk.Bond{Why: "together", N: together[o.Kind+o.Ref], At: desk.Moment{Time: o.At}})
			if o.Kind == "word" {
				out.Centre.With = append(out.Centre.With, o.Name)
			}
		}
		for from, to := range d.called {
			if old, ok := strings.CutPrefix(from, "word:"); ok && "work:"+to == out.Centre.Ref && old != out.Centre.Ref {
				out.Centre.Also = append(out.Centre.Also, desk.Term{Ref: old, Name: strings.TrimPrefix(old, "work:")})
			}
		}
	}
	taken := func(x desk.Mote) bool {
		return x.Kind == out.Centre.Kind && x.Ref == out.Centre.Ref || slices.ContainsFunc(out.Near, func(y desk.Mote) bool { return y.Kind == x.Kind && y.Ref == x.Ref })
	}
	for i, n := range out.Near {
		var next []desk.Mote
		if n.Kind == "matter" {
			for _, l := range ties[n.Ref] {
				x := thing(l)
				x.Tie = desk.Bond{Why: l.Why, At: desk.Moment{Time: l.At}}
				next = append(next, x)
			}
		} else {
			for _, t := range in[n.Kind+n.Ref] {
				x := matter(t)
				l := ties[t.ID][slices.IndexFunc(ties[t.ID], func(l desk.Tie) bool { return l.Kind == n.Kind && l.Ref == n.Ref })]
				x.Tie = desk.Bond{Why: l.Why, At: desk.Moment{Time: l.At}}
				next = append(next, x)
			}
		}
		for _, x := range next {
			b := x.Tie
			b.I, x.Tie = i, desk.Bond{}
			if taken(x) {
				continue
			}
			if j := slices.IndexFunc(out.Far, func(y desk.Mote) bool { return y.Kind == x.Kind && y.Ref == x.Ref }); j >= 0 {
				out.Far[j].Of = append(out.Far[j].Of, b)
			} else if len(out.Far) < 14 {
				x.Of = []desk.Bond{b}
				out.Far = append(out.Far, x)
			}
		}
	}
	return out, nil
}
