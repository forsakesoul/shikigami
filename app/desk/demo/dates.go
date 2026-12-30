package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// title, where, who and quote; all of it is made up.
var said = map[string][5][4]string{
	"zh-Hans": {
		{"新版首页评审", "设计群", "小林", "周四下午三点过一下新版首页，大家都来"},
		{"交季度总结", "诺拉", "诺拉", "季度总结下周五之前发我"},
		{"聊预算", "诺拉", "诺拉", "那就明天上午十点聊预算"},
		{"看场地", "场地预订", "场地预订", "周六下午四点的看场地取消了"},
		{"小周休假", "设计群", "小周", ""},
	},
	"en": {
		{"Homepage review", "Design", "Lin", "Homepage review Thursday at 3pm, everybody please"},
		{"Quarterly summary", "Nora", "Nora", "Send me the quarterly summary by next Friday"},
		{"Budget talk", "Nora", "Nora", "Budget talk tomorrow at 10am then"},
		{"Venue visit", "Venue desk", "Venue desk", "Saturday's visit at 4pm is cancelled"},
		{"Joe on leave", "Design", "Joe", ""},
	},
	"ja": {
		{"新トップページのレビュー", "デザイン", "リン", "木曜の午後3時に新トップページを見ます。全員参加で"},
		{"四半期まとめの提出", "ノラ", "ノラ", "四半期まとめは来週の金曜までに送ってください"},
		{"予算の相談", "ノラ", "ノラ", "では明日の午前10時に予算の話をしましょう"},
		{"会場の下見", "会場予約", "会場予約", "土曜午後4時の下見は中止になりました"},
		{"ジョーさん 休暇", "デザイン", "ジョー", ""},
	},
	"es": {
		{"Revisión de la portada", "Diseño", "Lin", "Revisamos la portada el jueves a las 3 de la tarde, venid todos"},
		{"Resumen trimestral", "Nora", "Nora", "Envíame el resumen trimestral antes del viernes que viene"},
		{"Hablar del presupuesto", "Nora", "Nora", "Entonces hablamos del presupuesto mañana a las 10"},
		{"Visita al local", "Reservas", "Reservas", "Se cancela la visita del sábado a las 4 de la tarde"},
		{"Joe: vacaciones", "Diseño", "Joe", ""},
	},
}

func dates(scene Scene, now time.Time, lang string) *desk.Dates {
	if scene == Empty {
		return &desk.Dates{}
	}
	at := func(days, hour int) desk.When {
		y, m, d := now.AddDate(0, 0, days).Date()
		return desk.When{At: time.Date(y, m, d, hour, 0, 0, 0, now.Location())}
	}
	// The days that the quotes name, at least two days from now.
	next := func(day time.Weekday) int { return 2 + int(day-now.AddDate(0, 0, 2).Weekday()+7)%7 }
	p := make([]desk.Plan, 5)
	for i, x := range said[lang] {
		p[i] = desk.Plan{ID: "d" + string(rune('1'+i)), Title: x[0], Where: x[1], Who: x[2], Quote: x[3], Said: now.Add(-time.Duration(20+i*35) * time.Minute)}
	}
	p[0].When = at(next(time.Thursday), 15)
	p[1].Day = now.AddDate(0, 0, 7-int(now.Weekday()+6)%7+4).Format(time.DateOnly)
	p[2].When, p[2].Moved = at(1, 10), true
	p[3].When = at(next(time.Saturday), 16)
	p[4].Day, p[4].To = now.AddDate(0, 0, 12).Format(time.DateOnly), now.AddDate(0, 0, 14).Format(time.DateOnly)
	d := &desk.Dates{On: true, Reads: []string{"Lark", "Mail"}, Place: "far", Reach: scene != NoLark, Made: append(slices.Clone(p[:3]), p[4]), Gone: slices.Clone(p[3:4])}
	if scene == NoLark {
		d.Reads[0] = "WeChat"
		d.Place = "mac"
	}
	if scene == Normal {
		d.Clash = []desk.Clash{{Plan: p[0], Minutes: 30}}
	}
	if scene == Offline {
		d.Stuck = "signin"
		d.Trouble = "quota"
	}
	return d
}

func cloneDates(d *desk.Dates) *desk.Dates {
	if d == nil {
		return nil
	}
	c := *d
	c.Made, c.Gone, c.Clash = slices.Clone(d.Made), slices.Clone(d.Gone), slices.Clone(d.Clash)
	return &c
}

// takeBack undoes what was done by itself.
func (d *Service) takeBack(id string) error {
	x := d.s.Dates
	by := func(p desk.Plan) bool { return p.ID == id }
	if i := slices.IndexFunc(x.Gone, by); i >= 0 {
		x.Made = append(x.Made, x.Gone[i])
		x.Gone = slices.Delete(x.Gone, i, i+1)
		return nil
	}
	n := len(x.Made)
	if x.Made = slices.DeleteFunc(x.Made, by); len(x.Made) == n {
		return errGone
	}
	return nil
}
