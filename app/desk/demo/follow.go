package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// What to ask, how one ended and why, the days of a repeating one, and what it says when it does not understand.
var toAsk = map[string][8]string{
	"zh-Hans": {"对账接口好了没", "测试环境今晚能不能用", "这周的进度发了没", "周末几点集合", "对方已经回了", "接口文档已经发到群里了", "工作日 09:30（到 1/29）", "时间没看懂。"},
	"en":      {"if the ledger API is done", "whether the test server is free tonight", "if this week's progress is out", "when we meet on Saturday", "they have answered already", "The API notes are in the group", "weekdays 09:30 (until 1/29)", "That time was not understood."},
	"ja":      {"照合 API は終わったか", "テスト環境は今夜使えるか", "今週の進捗は出たか", "週末は何時集合か", "すでに返事が来ています", "API の資料はグループに置きました", "平日 09:30 (1/29 まで)", "時刻がわかりませんでした。"},
	"es":      {"si la API de conciliación está lista", "si el entorno de pruebas está libre esta noche", "si ya salió el avance de la semana", "a qué hora quedamos el sábado", "ya ha respondido", "Las notas de la API están en el grupo", "laborables 09:30 (hasta 29/1)", "No se entendió la hora."},
}

func follow(scene Scene, now time.Time, lang string, chats []desk.Chat) []desk.Follow {
	out := []desk.Follow{}
	if scene == Empty || len(chats) == 0 {
		return out
	}
	w, n := toAsk[lang], cast[lang]
	at := func(days, hour, minute int) time.Time {
		y, m, d := now.AddDate(0, 0, days).Date()
		return time.Date(y, m, d, hour, minute, 0, 0, now.Location())
	}
	times := []string{at(1, 9, 0).Format("2006-01-02 15:04"), at(1, 14, 0).Format("2006-01-02 15:04")}
	put := func(id, chat string, f desk.Follow) {
		if i := slices.IndexFunc(chats, func(c desk.Chat) bool { return c.ID == chat }); i >= 0 {
			c := chats[i]
			f.ID, f.App, f.Chat, f.Name, f.Scope, f.Who, f.Halted = string(c.App)+":"+id, c.App, c.ID, c.Name, c.Scope, c.Who, scene == Paused
			out = append(out, f)
		}
	}
	put("4", "c4", desk.Follow{What: w[1], State: "ask", Due: now.Add(-20 * time.Minute), From: n["s2"], Times: times})
	put("1", "c1", desk.Follow{What: w[0], State: "set", Due: at(1, 10, 0), From: n["s1"], Times: times})
	put("2", "c2", desk.Follow{What: w[2], State: "set", Due: at(1, 9, 30), Every: w[6], CanSkip: true, Times: []string{"09:00", "10:00"}})
	for _, c := range chats {
		if c.App == desk.WeChat {
			put("5", c.ID, desk.Follow{What: w[3], State: "set", Due: at(3, 18, 0), Times: times})
			break
		}
	}
	put("3", "c5", desk.Follow{What: w[0], State: "done", Due: now.Add(-3 * time.Hour), Ended: now.Add(-3 * time.Hour), Result: w[4], Why: w[5]})
	return out
}

// askLater changes one of them, as the service does.
func (d *Service) askLater(a desk.Action) error {
	i := slices.IndexFunc(d.s.Follow, func(f desk.Follow) bool { return f.ID == a.ID && f.State != "done" })
	if i < 0 {
		return errGone
	}
	l := slices.Clone(d.s.Follow)
	switch f := &l[i]; a.Do {
	case desk.FollowSkip:
		f.Due = f.Due.AddDate(0, 0, 1)
	case desk.FollowMove:
		to, err := time.ParseInLocation("2006-01-02 15:04", a.Text, time.Local)
		if clock, bad := time.Parse("15:04", a.Text); err != nil && bad == nil {
			y, m, day := f.Due.Date()
			to, err = time.Date(y, m, day, clock.Hour(), clock.Minute(), 0, 0, f.Due.Location()), nil
		}
		if err != nil {
			return &desk.Unclear{Say: toAsk[d.lang][7]}
		}
		f.Due, f.State = to, "set"
	default:
		l = slices.Delete(l, i, i+1)
	}
	d.s.Follow = l
	return nil
}
