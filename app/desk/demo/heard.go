package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// tales are those that others speak of: name, side, what they look after, and
// what was passed on.
var tales = map[string][3][6]string{
	"zh-Hans": {{"老秦", "澄海", "支付接口", "接口下周能好", "给一份字段说明", "字段名改过了"}, {"秦姐", "澄海", "", "要先看测试结果", "", ""}, {"程屿", "", "", "周末可以一起爬山", "", ""}},
	"en":      {{"Tomas", "Clearsea", "payment API", "The API will be ready next week", "a description of the fields", "The field names were changed"}, {"Tomas B.", "Clearsea", "", "Wants to see the test results first", "", ""}, {"Imke", "", "", "Would join the hike at the weekend", "", ""}},
	"ja":      {{"佐野", "澄海", "決済 API", "API は来週できるそうです", "項目の説明書を送る", "項目名は変更済み"}, {"佐野（澄海）", "澄海", "", "先にテスト結果を見たい", "", ""}, {"波瑠", "", "", "週末の山登りに来られる", "", ""}},
	"es":      {{"Bruno", "Mar Claro", "API de pagos", "La API estará lista la semana que viene", "una descripción de los campos", "Los nombres de los campos ya cambiaron"}, {"Bruno S.", "Mar Claro", "", "Quiere ver antes los resultados", "", ""}, {"Ainhoa", "", "", "Se apunta a la excursión", "", ""}},
}

func heard(now time.Time, lang string) []desk.Heard {
	n, t := cast[lang], tales[lang]
	ago := func(days int) time.Time { return now.AddDate(0, 0, -days) }
	return []desk.Heard{
		{ID: "h1", Name: t[0][0], Side: t[0][1], Does: t[0][2], Circle: desk.Work, Via: []desk.Passer{{Key: "p1", Name: n["c1"]}}, Last: ago(1), Words: []desk.Hearsay{
			{ID: "w3", By: n["c1"], App: "lark", Where: n["c2"], At: ago(1), Kind: "did", Text: t[0][5]},
			{ID: "w2", By: n["c1"], App: "lark", Where: n["c2"], At: ago(2), Kind: "promised", Text: t[0][4], Due: now.AddDate(0, 0, 1).Format(time.DateOnly)},
			{ID: "w1", By: n["c1"], App: "lark", Where: n["c1"], At: ago(4), Kind: "said", Text: t[0][3]}}},
		{ID: "h2", Name: t[1][0], Side: t[1][1], Circle: desk.Work, Via: []desk.Passer{{Key: "p5", Name: n["p5"]}}, Last: ago(3), Words: []desk.Hearsay{
			{ID: "w4", By: n["p5"], App: "lark", Where: n["p5"], At: ago(3), Kind: "wanted", Text: t[1][3]}}},
		{ID: "h3", Name: t[2][0], Circle: desk.Life, Via: []desk.Passer{{Key: "wechat:p6", Name: n["c6"]}}, Last: ago(2), Words: []desk.Hearsay{
			{ID: "w5", By: n["c6"], App: "wechat", Where: n["c6"], At: ago(2), Kind: "said", Text: t[2][3]}}},
	}
}

// noteHeard changes them as the real service does.
func noteHeard(x *desk.Net, a desk.Action) error {
	if a.Tag == "quiet" {
		x.Quiet = slices.DeleteFunc(slices.Clone(x.Quiet), func(y string) bool { return y == a.ID })
		if a.Text != "on" {
			x.Quiet = append(x.Quiet, a.ID)
		}
		return nil
	}
	x.Heard = slices.Clone(x.Heard)
	at := func(id string) int { return slices.IndexFunc(x.Heard, func(h desk.Heard) bool { return h.ID == id }) }
	i := at(a.ID)
	if i < 0 {
		return errGone
	}
	h := &x.Heard[i]
	switch a.Tag {
	case "name":
		h.Name = a.Text
	case "side":
		h.Side = a.Text
	case "does":
		h.Does = a.Text
	case "is":
		h.Is = a.Person
	case "via":
		k := slices.IndexFunc(x.People, func(k desk.Known) bool { return k.Side(a.Person).Key != "" })
		if k < 0 {
			return errGone
		}
		h.Via = []desk.Passer{{Key: a.Person, Name: x.People[k].Name}}
	case "done", "open":
		h.Words = slices.Clone(h.Words)
		for j := range h.Words {
			if h.Words[j].ID == a.Text {
				h.Words[j].Done = a.Tag == "done"
			}
		}
	case "same":
		j := at(a.Person)
		if j < 0 {
			return errGone
		}
		o := x.Heard[j]
		h.Words, h.Via, h.Joined = slices.Concat(h.Words, o.Words), slices.Concat(h.Via, o.Via), true
		x.Heard = slices.Delete(x.Heard, j, j+1)
	case "drop":
		x.Heard = slices.Delete(x.Heard, i, i+1)
	}
	return nil
}
