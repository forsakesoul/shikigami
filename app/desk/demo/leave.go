package demo

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

// leaves puts some colleagues on leave, and says for what somebody can be named
// during the user's own.
func leaves(s *desk.Snapshot, now time.Time) {
	day := func(n int) string { return now.AddDate(0, 0, n).Format(time.DateOnly) }
	s.Absent = []desk.Absence{}
	for _, c := range s.Contacts {
		switch c.ID {
		case "p2":
			s.Absent = append(s.Absent, desk.Absence{ID: c.ID, Name: c.Name, App: c.App, From: day(-1), To: day(3), Back: back(now.AddDate(0, 0, 3)), Waits: 2})
		case "p5":
			s.Absent = append(s.Absent, desk.Absence{ID: c.ID, Name: c.Name, App: c.App, From: day(9), To: day(9), Back: back(now.AddDate(0, 0, 9))})
		}
	}
	s.AwayWith = &desk.AwayWith{Projects: []desk.Spot{{ID: "Atlas", Name: "Atlas"}}}
	for _, c := range s.Chats {
		if c.App == desk.Lark && c.Scope == desk.Group {
			s.AwayWith.Groups = append(s.AwayWith.Groups, desk.Spot{ID: c.ID, Name: c.Name})
		}
	}
}

// back is the first working day after it.
func back(last time.Time) string {
	d := last.AddDate(0, 0, 1)
	for d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
		d = d.AddDate(0, 0, 1)
	}
	return d.Format(time.DateOnly)
}

// awayOf is the leave that the user chose.
func (d *Service) awayOf(a desk.Action) *desk.Away {
	var p desk.AwayPlan
	from, err := time.Time{}, json.Unmarshal([]byte(a.Text), &p)
	if err == nil {
		from, err = time.ParseInLocation(time.DateOnly, p.From, time.Local)
	}
	to, bad := time.ParseInLocation(time.DateOnly, p.To, time.Local)
	if err != nil || bad != nil || to.Before(from) {
		return nil
	}
	t := words.For(d.lang).Leaves
	x := &desk.Away{On: true, Days: t.Span(from, to), From: p.From, To: p.To, Mark: p.Mark}
	if p.Wait {
		p.Rules = []desk.AwayNamed{{Scope: "all"}}
	}
	for _, r := range p.Rules {
		where, name := t.Everything, ""
		for _, y := range slices.Concat(d.s.AwayWith.Groups, d.s.AwayWith.Projects) {
			if r.Scope != "all" && y.ID == r.ID {
				name = y.Name
				where = map[string]string{"group": t.Group, "project": t.Project}[r.Scope] + name
			}
		}
		rule, who := desk.AwayRule{Scope: r.Scope, ID: r.ID, Name: name}, []string{}
		for _, id := range r.People {
			if c := d.contact(id); c != nil {
				rule.People, who = append(rule.People, desk.Decider{ID: id, Name: c.Name}), append(who, c.Name)
			}
		}
		if len(who) == 0 {
			who = []string{t.WaitThere}
		}
		x.Plan, x.Rules = append(x.Plan, rule), append(x.Rules, where+" → "+strings.Join(who, ", "))
	}
	return x
}

func (d *Service) awayCard(a desk.Action) string {
	x := d.awayOf(a)
	if x == nil {
		return ""
	}
	t := words.For(d.lang).Leaves
	mark := t.Unmarked
	if x.Mark {
		mark = t.Marked
	}
	return x.Days + "\n\n· " + strings.Join(append(slices.Clone(x.Rules), mark), "\n· ")
}

func (d *Service) leave(a desk.Action) error {
	s := &d.s
	i := slices.IndexFunc(s.Absent, func(x desk.Absence) bool { return x.ID == a.ID })
	switch a.Do {
	case desk.SetAway:
		x := d.awayOf(a)
		if x == nil {
			return errGone
		}
		s.Away = x
	case desk.EndAbsence:
		if i < 0 {
			return errGone
		}
		s.Absent = slices.Delete(slices.Clone(s.Absent), i, i+1)
	case desk.NoteAbsence:
		c := d.contact(strings.TrimPrefix(a.ID, "wechat:"))
		from, to, ok := strings.Cut(a.Text, " ")
		last, err := time.ParseInLocation(time.DateOnly, to, time.Local)
		if c == nil || !ok || err != nil {
			return errGone
		}
		x := desk.Absence{ID: a.ID, Name: c.Name, App: c.App, From: from, To: to, Back: back(last)}
		s.Absent = slices.Clone(s.Absent)
		if i < 0 {
			s.Absent = append(s.Absent, x)
		} else {
			x.Waits = s.Absent[i].Waits
			s.Absent[i] = x
		}
		slices.SortFunc(s.Absent, func(a, b desk.Absence) int { return strings.Compare(a.To, b.To) })
	}
	return nil
}
