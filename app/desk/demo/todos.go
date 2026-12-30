package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// title, who and where; all of it is made up.
var duties = map[string][5][3]string{
	"zh-Hans": {{"回诺拉：场地定哪一家", "诺拉", "春季活动的场地"}, {"把签好的合同寄回去", "小林", "合同终稿"}, {"付七月的电费", "城南电力", "七月账单"}, {"填一下参会信息", "会务组", "参会登记"}, {"确认发布会的时间", "小周", "发布会"}},
	"en":      {{"Reply to Nora: which venue to take", "Nora", "Venue for the spring event"}, {"send the signed contract back", "Lin", "Final contract"}, {"pay the July electricity bill", "Southside Power", "Your July bill"}, {"fill in the attendance form", "Event desk", "Registration"}, {"confirm the time of the launch", "Joe", "Launch"}},
	"ja":      {{"ノラさんに返信：どの会場にするか", "ノラ", "春のイベントの会場"}, {"署名済みの契約書を返送する", "リン", "契約書の最終版"}, {"7月分の電気料金を支払う", "南部電力", "7月のご請求"}, {"参加者情報を記入する", "事務局", "参加登録"}, {"発表会の時間を確定する", "ジョー", "発表会"}},
	"es":      {{"Responder a Nora: qué local elegir", "Nora", "Local para el evento de primavera"}, {"devolver el contrato firmado", "Lin", "Contrato final"}, {"pagar la luz de julio", "Eléctrica del Sur", "Factura de julio"}, {"rellenar el formulario de asistencia", "Organización", "Inscripción"}, {"confirmar la hora de la presentación", "Joe", "Presentación"}},
}
var remindersList = map[string]string{"zh-Hans": "式神待办", "en": "Shikigami to-dos", "ja": "式神のやること", "es": "Pendientes de Shikigami"}

func todos(scene Scene, now time.Time, lang string) *desk.Todos {
	if scene == Empty {
		return &desk.Todos{Level: "off"}
	}
	x := &desk.Todos{Level: "auto", Looked: now.Add(-12 * time.Minute), Reminders: "ok", List: remindersList[lang]}
	for i, d := range duties[lang] {
		x.Items = append(x.Items, desk.Todo{ID: "t" + string(rune('1'+i)), Title: d[0], Who: d[1], Where: d[2], At: now.Add(-time.Duration(1+i*5) * time.Hour), CanOpen: true})
	}
	x.Items[0].Due = now.AddDate(0, 0, 1).Format(time.DateOnly)
	x.Items[1].Seems = true
	x.Items[2].Held, x.Items[2].Wants, x.Items[2].Due = "careful", []string{"money", "link"}, now.AddDate(0, 0, 6).Format(time.DateOnly)
	x.Items[3].Held = "full"
	finish(&x.Items[4], "reply", now.Add(-time.Hour))
	switch scene {
	case Trial:
		x.Reminders = "none"
	case Paused:
		x.Reminders = "access"
	case Offline:
		x.Stuck, x.Reminders = true, "failed"
	}
	return x
}

func finish(x *desk.Todo, by string, at time.Time) {
	x.Done, x.Held, x.Seems = true, "", false
	x.Ended = &struct {
		By  string
		At  time.Time
		Why string
	}{By: by, At: at}
}

func cloneTodos(x *desk.Todos) *desk.Todos {
	if x == nil {
		return nil
	}
	c := *x
	c.Items = slices.Clone(x.Items)
	return &c
}

// duty does what the user says about one of them.
func (d *Service) duty(a desk.Action) error {
	s := d.s.Todos
	switch a.Do {
	case desk.TodoLevel:
		s.Level = a.Text
		return nil
	case desk.TodoAllow:
		s.Reminders = "ok"
		return nil
	case desk.TodoShut:
		s.Open = nil
		return nil
	}
	i := slices.IndexFunc(s.Items, func(x desk.Todo) bool { return x.ID == a.ID })
	if i < 0 {
		return errGone
	}
	switch x := &s.Items[i]; a.Do {
	case desk.TodoKeep:
		x.Held = ""
	case desk.TodoDone:
		finish(x, "user", d.Now())
	case desk.TodoUndone:
		x.Done, x.Ended = false, nil
	case desk.TodoDrop:
		s.Items = slices.Delete(s.Items, i, i+1)
	case desk.TodoOpen:
		s.Open = &struct{ ID, Text string }{x.ID, x.Where + "\n" + x.Title}
	}
	return nil
}
