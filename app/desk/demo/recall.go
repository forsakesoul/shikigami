package demo

import (
	"slices"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// recalled is what the made-up user remembers people by: the sentence on who it
// is, four things, one of their own, and the lines two of them rest on.
type recalled struct {
	gist, own string
	things    [5]string
	lines     [3]string
	room      string
}

var recalls = map[string]recalled{
	"zh-Hans": {"大学同学，现在是同组的后端负责人。最近在聊对账接口和清迈的陶瓷店", "上次一起吃饭，坐我旁边那个", [5]string{"表姐在清迈开了家陶瓷店，寄过你一只蓝杯子", "爬鸡笼山时你把水壶掉下去了，喝的是她的水", "养了只橘猫，把会议纪要啃了一角", "说过「周五不上线，周五只喝茶」", "搬家时帮忙抬过沙发"}, [3]string{"我表姐在清迈的店开张了，寄了只蓝杯子给你", "收到了，天天在用", "你的水壶还在山底下呢哈哈"}, "周末徒步"},
	"en":      {"Went to university with you, now leads the backend in your team. Lately about the reconciliation API and a pottery shop in Chiang Mai", "Sat next to me at the last dinner", [5]string{"A cousin of hers opened a pottery shop in Chiang Mai and sent you a blue cup", "You dropped your bottle on the hike and drank her water", "Her ginger cat ate a corner of the minutes", "Said “no releases on Fridays, only tea”", "Helped carry your sofa when you moved"}, [3]string{"My cousin's shop in Chiang Mai is open, a blue cup is on its way to you", "Got it, I use it every day", "Your bottle is still down there, haha"}, "Weekend hikes"},
	"ja":      {"大学の同級生で、今は同じチームのバックエンド責任者。最近は照合 API とチェンマイの陶器店の話", "前の食事で隣に座った人", [5]string{"いとこがチェンマイに陶器店を開き、青いカップを送ってくれた", "登山であなたが水筒を落とし、水を分けてもらった", "飼っている茶トラが議事録の端をかじった", "「金曜はリリースしない、お茶だけ」と言った", "引っ越しでソファを運んでくれた"}, [3]string{"いとこのチェンマイの店が開いたよ。青いカップを送ったから", "届いた、毎日使ってる", "水筒、まだ谷底だね"}, "週末ハイキング"},
	"es":      {"Compañera de la universidad, ahora lleva el backend de tu equipo. Últimamente, la API de conciliación y una tienda de cerámica en Chiang Mai", "La que cenó a mi lado la última vez", [5]string{"Su prima abrió una tienda de cerámica en Chiang Mai y te mandó una taza azul", "En la excursión se te cayó la botella y bebiste de la suya", "Su gato naranja se comió una esquina del acta", "Dijo «los viernes no se publica, solo té»", "Ayudó a subir el sofá en tu mudanza"}, [3]string{"La tienda de mi prima en Chiang Mai ya abrió, te mandé una taza azul", "Llegó, la uso todos los días", "Tu botella sigue ahí abajo"}, "Excursiones"},
}

// selves is what two of them said about themselves: a birthday, how to write to
// them and in which words, and where they work now and did before.
var selves = map[string][5]string{
	"zh-Hans": {"我生日快到了，到时候一起吃饭", "打字，别发语音", "以后有事打字吧，语音我经常听不了", "青瓷设计", "云杉科技"},
	"en":      {"My birthday is coming up, let's have dinner", "Write, no voice messages", "Please write, I often can't listen to voice messages", "Celadon Design", "Spruce Tech"},
	"ja":      {"もうすぐ誕生日だから、一緒にご飯行こう", "文字で。ボイスメッセージは避ける", "用事は文字でお願い。音声は聞けないことが多くて", "青磁デザイン", "スプルーステック"},
	"es":      {"Se acerca mi cumpleaños, vamos a cenar", "Por escrito, sin audios", "Mejor por escrito, muchas veces no puedo oír audios", "Celadón Diseño", "Abeto Tech"},
}

// recall gives two people what they are remembered by.
func recall(x *desk.Net, now time.Time, lang string) {
	r := recalls[lang]
	ago := func(days int) time.Time { return now.AddDate(0, 0, -days) }
	for i := range x.People {
		k := &x.People[i]
		switch k.ID {
		case "p1":
			k.Gist = desk.Gist{Key: "wechat:p1w", Text: r.gist, By: "read"}
			k.Moments = []desk.Impression{
				{ID: "m0", Text: r.own, At: ago(40), By: "said", Sure: true, App: "wechat"},
				{ID: "m1", Text: r.things[0], At: ago(12), By: "read", Sure: true, App: "wechat", Quote: []desk.Quoted{{Text: r.lines[0]}, {Mine: true, Text: r.lines[1]}}},
				{ID: "m2", Text: r.things[1], At: ago(80), By: "read", Sure: true, App: "wechat", Where: r.room, Group: true, Quote: []desk.Quoted{{Text: r.lines[2]}}},
				{ID: "m3", Text: r.things[2], At: ago(20), By: "read", App: "lark"},
				{ID: "m4", Text: r.things[3], At: ago(33), By: "read", Sure: true, App: "lark"},
				{ID: "m5", Text: r.things[4], At: ago(200), By: "read", Sure: true, App: "wechat"},
			}
			k.Contacts = []desk.Number{
				{ID: "n1", What: "phone", Text: "138 0000 1234", Sure: true, By: "own", App: "wechat", At: ago(9), Quote: []desk.Quoted{{Text: "138 0000 1234"}}},
				{ID: "n2", What: "email", Text: "zhixia@example.com", By: "maybe", App: "lark", At: ago(30)},
				{ID: "n3", What: "phone", Text: "139 0000 5678", Sure: true, By: "own", App: "wechat", At: ago(400), Old: true},
			}
			o := selves[lang]
			k.Own = []desk.Number{
				{ID: "o1", What: "birthday", Text: now.AddDate(0, 0, 1).Format("01-02"), Sure: true, By: "read", App: "wechat", At: ago(50), Quote: []desk.Quoted{{Text: o[0]}}},
				{ID: "o2", What: "habit", Text: o[1], Sure: true, By: "read", App: "lark", At: ago(14), Quote: []desk.Quoted{{Text: o[2]}}},
			}
		case "wechat:p6":
			k.Moments = []desk.Impression{{ID: "m9", Text: r.things[4], At: ago(5), By: "read", Sure: true, App: "wechat"}}
			k.Own = []desk.Number{
				{ID: "o3", What: "company", Text: selves[lang][3], Sure: true, By: "read", App: "wechat", At: ago(5)},
				{ID: "o4", What: "company", Text: selves[lang][4], Sure: true, By: "read", App: "wechat", At: ago(500), Old: true},
			}
		}
	}
}

// remember carries out a change to a moment, a contact or the sentence on
// somebody. False: it is about something else.
func remember(x *desk.Net, a desk.Action, now time.Time) (bool, error) {
	for i := range x.People {
		k := &x.People[i]
		k.Moments, k.Contacts, k.Own = slices.Clone(k.Moments), slices.Clone(k.Contacts), slices.Clone(k.Own)
		mine := slices.ContainsFunc(k.Sides, func(y desk.Side) bool { return y.Key == a.ID })
		m := slices.IndexFunc(k.Moments, func(y desk.Impression) bool { return y.ID == a.ID })
		c := slices.IndexFunc(k.Contacts, func(y desk.Number) bool { return y.ID == a.ID })
		o := slices.IndexFunc(k.Own, func(y desk.Number) bool { return y.ID == a.ID })
		switch {
		case (a.Tag == "birthday" || a.Tag == "company" || a.Tag == "habit") && mine:
			k.Own = append(k.Own, desk.Number{ID: "own" + a.Text, What: a.Tag, Text: a.Text, Sure: true, By: "said", App: k.Sides[0].App, At: now})
		case a.Tag == "own" && o >= 0:
			if a.Text == "" {
				k.Own = slices.Delete(k.Own, o, o+1)
			} else {
				k.Own[o].Text, k.Own[o].Sure, k.Own[o].By = a.Text, true, "said"
			}
		case a.Tag == "recall" && mine:
			k.Moments = slices.Insert(k.Moments, 0, desk.Impression{ID: "own" + a.Text, Text: a.Text, At: now, By: "said", Sure: true, App: k.Sides[0].App})
		case a.Tag == "gist" && mine:
			k.Gist = desk.Gist{Key: a.ID, Text: a.Text, By: "said"}
		case (a.Tag == "phone" || a.Tag == "email") && mine:
			k.Contacts = slices.Insert(k.Contacts, 0, desk.Number{ID: "own" + a.Text, What: a.Tag, Text: a.Text, Sure: true, By: "said", App: k.Sides[0].App, At: now})
		case strings.HasPrefix(a.Tag, "moment") && m >= 0:
			switch {
			case a.Tag == "moment-first":
				y := k.Moments[m]
				y.First = true
				k.Moments = slices.Insert(slices.Delete(k.Moments, m, m+1), 0, y)
			case a.Text == "":
				k.Moments = slices.Delete(k.Moments, m, m+1)
			default:
				k.Moments[m].Text, k.Moments[m].By, k.Moments[m].Sure = a.Text, "said", true
			}
		case a.Tag == "contact" && c >= 0:
			if a.Text == "" {
				k.Contacts = slices.Delete(k.Contacts, c, c+1)
			} else {
				k.Contacts[c].Text, k.Contacts[c].Sure = a.Text, true
			}
		default:
			continue
		}
		return true, nil
	}
	if slices.Contains([]string{"recall", "gist", "phone", "email", "moment", "moment-first", "contact", "own", "birthday", "company", "habit"}, a.Tag) {
		return true, errGone
	}
	return false, nil
}
