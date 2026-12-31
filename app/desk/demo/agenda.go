package demo

import (
	"context"
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// What stands in the user's calendar: a weekly meeting and its room, a review,
// a rehearsal, a talk, a hike, and how an earlier question ended.
var week = map[string][7]string{
	"zh-Hans": {"周会", "3 楼会议室", "登录改造评审", "星图上线演练", "一对一", "周末徒步", "测试环境好了"},
	"en":      {"Weekly", "Room 3", "Sign-in review", "Launch rehearsal", "One-on-one", "Hike", "The test server is up"},
	"ja":      {"週次ミーティング", "3 階会議室", "ログイン改修レビュー", "リリースのリハーサル", "1on1", "ハイキング", "テスト環境が直りました"},
	"es":      {"Reunión semanal", "Sala 3", "Revisión del acceso", "Ensayo del lanzamiento", "Uno a uno", "Excursión", "El entorno de pruebas ya va"},
}

// Agenda makes up a few days.
func (d *Service) Agenda(ctx context.Context, a desk.AgendaAsk) (x desk.Agenda, err error) {
	if err := d.wait(ctx); err != nil {
		return x, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.scene == Failed {
		return x, ErrDown
	}
	if a.Keep != nil {
		d.beside = slices.Clone(a.Keep)
	}
	w, n := week[d.lang], cast[d.lang]
	first, end := a.From, a.From.AddDate(0, 0, a.Days)
	in := func(from, to time.Time) bool { return to.After(first) && from.Before(end) }
	days := func(fn func(day time.Time, name time.Weekday)) {
		for i := range a.Days {
			day := first.AddDate(0, 0, i)
			fn(day, day.Weekday())
		}
	}
	at := func(day time.Time, h, m int) time.Time {
		return time.Date(day.Year(), day.Month(), day.Day(), h, m, 0, 0, day.Location())
	}
	x.Lark = d.scene != NoLark
	if d.scene == Trial {
		x.Unread = []string{"google"}
	}
	if d.scene == Offline {
		x.Why = "signin"
	}
	if x.Lark && x.Why == "" && d.scene != Empty {
		days(func(day time.Time, name time.Weekday) {
			add := func(h, m, h2, m2 int, title, where, by string) {
				x.Events = append(x.Events, desk.Event{Title: title, Where: where, By: by, From: at(day, h, m), To: at(day, h2, m2)})
			}
			switch name {
			case time.Monday:
				add(10, 0, 11, 0, w[0], w[1], "")
			case time.Tuesday:
				add(9, 30, 10, 30, n["c2"], "", n["c1"])
			case time.Wednesday:
				add(11, 0, 12, 0, w[2], w[1], n["c4"])
			case time.Thursday:
				add(13, 0, 14, 30, w[3], "", n["c4"])
				add(14, 0, 15, 0, w[2], w[1], "")
			case time.Friday:
				add(10, 0, 11, 0, w[4], "", n["c4"])
			case time.Saturday:
				add(9, 30, 12, 0, w[5], "", "")
			}
		})
	}
	if q := d.s.Dates; q != nil {
		for _, p := range q.Made {
			from, to := p.At, p.At.Add(time.Hour)
			if p.Day != "" {
				from, _ = time.ParseInLocation(time.DateOnly, p.Day, first.Location())
				last := from
				if p.To != "" {
					last, _ = time.ParseInLocation(time.DateOnly, p.To, first.Location())
				}
				to = last.AddDate(0, 0, 1)
			}
			if in(from, to) {
				x.Plans = append(x.Plans, desk.Agreed{Plan: p, Leave: p.Quote == ""})
			}
		}
	}
	for _, l := range d.s.Absent {
		from, _ := time.ParseInLocation(time.DateOnly, l.From, first.Location())
		to, _ := time.ParseInLocation(time.DateOnly, l.To, first.Location())
		if in(from, to.AddDate(0, 0, 1)) {
			x.Leaves = append(x.Leaves, desk.Gone{Named: desk.Named{ID: l.ID, Name: l.Name}, Day: l.From, Last: l.To})
		}
	}
	for _, f := range d.s.Follow {
		if f.Every == "" {
			continue
		}
		days(func(day time.Time, name time.Weekday) {
			if y := at(day, f.Due.Local().Hour(), f.Due.Local().Minute()); y.After(f.Due) && name != time.Saturday && name != time.Sunday {
				x.Ahead = append(x.Ahead, desk.Again{ID: f.ID, At: y})
			}
		})
	}
	if i := slices.IndexFunc(d.s.Chats, func(c desk.Chat) bool { return c.ID == "c6" }); i >= 0 {
		c, day := d.s.Chats[i], d.Now().AddDate(0, 0, -2)
		if due := at(day, 15, 0); in(due, due) {
			x.Before = append(x.Before, desk.Follow{ID: "lark:0", App: c.App, Chat: c.ID, Name: c.Name, Scope: c.Scope, Who: c.Who, What: toAsk[d.lang][1], State: "done", Due: due, Asked: due, Ended: due.Add(12 * time.Minute), Result: toAsk[d.lang][4], Why: w[6]})
		}
	}
	if !x.Lark || d.scene == Empty || d.s.Net == nil {
		return x, nil
	}
	x.Colleagues = true
	circle := d.beside
	if circle == nil {
		circle = []string{"p2", "p1", "p4"}
	}
	is := func(k desk.Known, id string) bool {
		return k.ID == id || slices.ContainsFunc(k.Accounts, func(h desk.Handle) bool { return h.Key == id })
	}
	for _, id := range circle {
		if i := slices.IndexFunc(d.s.Net.People, func(k desk.Known) bool { return is(k, id) }); i >= 0 {
			x.Circle = append(x.Circle, desk.Named{ID: d.s.Net.People[i].ID, Name: d.s.Net.People[i].Name})
		}
	}
	for _, p := range x.Circle {
		if !slices.Contains(a.With, "*") && !slices.Contains(a.With, p.ID) {
			continue
		}
		b := desk.Beside{Named: p}
		days(func(day time.Time, name time.Weekday) {
			add := func(h, m, h2, m2 int, title string) {
				b.Slots = append(b.Slots, desk.Event{Title: title, From: at(day, h, m), To: at(day, h2, m2)})
			}
			if name == time.Saturday || name == time.Sunday {
				return
			}
			switch p.ID {
			case "p1":
				add(10, 0, 11, 30, "")
				add(15, 0, 17, 0, "")
			case "p2":
				add(9, 30, 11, 0, "")
				add(13, 0, 14, 30, w[3])
			case "p4":
				add(14, 0, 15, 0, "")
			}
		})
		if p.ID == "p7" {
			b.Why = "hidden"
		}
		x.People = append(x.People, b)
	}
	return x, nil
}
