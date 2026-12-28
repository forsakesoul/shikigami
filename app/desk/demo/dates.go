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
		{"聊预算", "诺拉", "诺拉", "明天上午十点聊下预算行吗"},
		{"项目复盘", "设计群", "小林", "下周找个时间复盘"},
		{"看场地", "场地预订", "场地预订", "周六的看场地改到下午四点可以吗"},
	},
	"en": {
		{"Homepage review", "Design", "Lin", "Homepage review Thursday at 3pm, everybody please"},
		{"Quarterly summary", "Nora", "Nora", "Send me the quarterly summary by next Friday"},
		{"Budget talk", "Nora", "Nora", "Could we talk about the budget tomorrow at 10am?"},
		{"Project retrospective", "Design", "Lin", "Let's find a time next week for the retrospective"},
		{"Venue visit", "Venue desk", "Venue desk", "Could we move Saturday's visit to 4pm?"},
	},
	"ja": {
		{"新トップページのレビュー", "デザイン", "リン", "木曜の午後3時に新トップページを見ます。全員参加で"},
		{"四半期まとめの提出", "ノラ", "ノラ", "四半期まとめは来週の金曜までに送ってください"},
		{"予算の相談", "ノラ", "ノラ", "明日の午前10時に予算の話をできますか"},
		{"プロジェクトの振り返り", "デザイン", "リン", "来週どこかで振り返りをしましょう"},
		{"会場の下見", "会場予約", "会場予約", "土曜の下見を午後4時に変更できますか"},
	},
	"es": {
		{"Revisión de la portada", "Diseño", "Lin", "Revisamos la portada el jueves a las 3 de la tarde, venid todos"},
		{"Resumen trimestral", "Nora", "Nora", "Envíame el resumen trimestral antes del viernes que viene"},
		{"Hablar del presupuesto", "Nora", "Nora", "¿Hablamos del presupuesto mañana a las 10?"},
		{"Retrospectiva", "Diseño", "Lin", "Busquemos un rato la semana que viene para la retrospectiva"},
		{"Visita al local", "Reservas", "Reservas", "¿Podemos pasar la visita del sábado a las 4 de la tarde?"},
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
	p[2].When, p[2].Why = at(1, 10), "open"
	p[3].Why = "time"
	p[4].When, p[4].Old, p[4].Why = at(next(time.Saturday), 16), at(next(time.Saturday), 14), "moved"
	d := &desk.Dates{On: true, Asks: slices.Clone(p[2:]), Made: slices.Clone(p[:2])}
	if scene == Offline {
		d.Trouble = "quota"
	}
	return d
}

func cloneDates(d *desk.Dates) *desk.Dates {
	if d == nil {
		return nil
	}
	c := *d
	c.Asks, c.Made = slices.Clone(d.Asks), slices.Clone(d.Made)
	return &c
}

// decide answers a question or takes back an entry.
func (d *Service) decide(a desk.Action) error {
	x := d.s.Dates
	by := func(p desk.Plan) bool { return p.ID == a.ID }
	if a.Do == desk.DateUndo {
		n := len(x.Made)
		if x.Made = slices.DeleteFunc(x.Made, by); len(x.Made) == n {
			return errGone
		}
		return nil
	}
	i := slices.IndexFunc(x.Asks, by)
	if i < 0 {
		return errGone
	}
	p := x.Asks[i]
	if a.Do == desk.DateYes && p.At.IsZero() && p.Day == "" {
		// The demo understands one day only.
		if a.Text == "?" {
			x.Asks[i].Tried = true
			return nil
		}
		p.Day = d.Now().AddDate(0, 0, 7).Format(time.DateOnly)
	}
	x.Asks = slices.Delete(x.Asks, i, i+1)
	if a.Do == desk.DateYes {
		p.Moved, p.Why, p.Old = p.Why == "moved", "", desk.When{}
		x.Made = append(x.Made, p)
	}
	return nil
}
