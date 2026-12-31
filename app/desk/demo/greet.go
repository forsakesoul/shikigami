package demo

import (
	"encoding/json"
	"slices"
	"strconv"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

var greetSaid = map[string][4]string{
	"zh-Hans": {"新年快乐！新的一年一起多爬几座山", "新年快乐，万事如意", "祝您和您的家人新年快乐，身体健康，工作顺利，万事如意，阖家幸福，财源广进", "元旦快乐呀"},
	"en":      {"Happy New Year! More hikes together this year", "Happy New Year, all the best", "Wishing you and your family a happy New Year, good health, joy, success and prosperity in all you do", "Happy New Year!"},
	"ja":      {"あけましておめでとう！今年も山に行こう", "新年おめでとうございます", "あけましておめでとうございます。ご家族の皆様のご健康とご多幸を心よりお祈り申し上げます", "あけおめ、新年おめでとう"},
	"es":      {"¡Feliz año nuevo! Este año, más montaña", "Feliz año, mucha salud", "Feliz año nuevo a ti y a tu familia, con mucha salud, alegría, prosperidad y éxito en todo", "¡Feliz año!"},
}
var greetDraft = map[string][4]string{
	"zh-Hans": {"新年快乐！开春先爬一座，你挑", "新年快乐，今年也请多关照", "谢谢，也祝您全家新年好", "元旦快乐，好久没见了，过几天聚"},
	"en":      {"Happy New Year! You pick the first one", "Happy New Year to you too, and thank you for last year", "Thank you, the same to your family", "Happy New Year! It has been a while"},
	"ja":      {"あけましておめでとう！最初の山は任せるよ", "おめでとうございます。今年もよろしくお願いします", "ありがとうございます。よいお年になりますように", "おめでとう！久しぶりに会いたいね"},
	"es":      {"¡Feliz año! La primera la eliges tú", "Feliz año, y gracias por todo", "Gracias, igualmente para tu familia", "¡Feliz año! Cuánto tiempo"},
}

// Greeted puts New Year greetings among those who wait. The third reads as
// sent to many, and it is not noted what the user calls the fourth.
func (d *Service) Greeted() {
	d.mu.Lock()
	n, now := cast[d.lang], time.Now()
	list := slices.Clone(d.s.Waiting)
	for i, id := range []string{"o8", "o4", "o3", "p7"} {
		app, key := desk.Lark, id
		if i == 0 {
			app, key = desk.WeChat, "wechat:"+id
		}
		// Longest first, as the service sends them.
		at := now.Add(-time.Duration(10+7*i) * time.Minute)
		list = append(list, desk.Wait{ID: "greet" + strconv.Itoa(i), App: app, Scope: desk.Person, Name: n[id], Peer: key, Text: greetSaid[d.lang][i], Type: "text", At: at, From: at, Greeting: &desk.Greeting{Mass: i == 2, Unnamed: i == 3}})
	}
	d.s.Waiting = list
	d.mu.Unlock()
	d.changed()
}

// greet does something with several greetings at once.
func (d *Service) greet(a desk.Action) error {
	s := &d.s
	s.Waiting = slices.Clone(s.Waiting)
	if a.Do == desk.GreetStop {
		for i := range s.Waiting {
			if x := s.Waiting[i].Answer; x != nil && x.State == "queued" {
				y := *x
				y.State = "draft"
				s.Waiting[i].Answer = &y
			}
		}
		s.Greetings = nil
		return nil
	}
	var list []desk.Greet
	if json.Unmarshal([]byte(a.Text), &list) != nil {
		return errGone
	}
	n := 0
	for _, x := range list {
		i := slices.IndexFunc(s.Waiting, func(w desk.Wait) bool { return w.ID == x.ID && w.Greeting != nil })
		if i < 0 {
			continue
		}
		n++
		if a.Do == desk.GreetSend {
			s.Waiting[i].Answer = &desk.Answer{ID: "answer-" + x.ID, State: "queued", Text: x.Text}
		} else {
			s.Waiting[i].Answer = &desk.Answer{ID: "answer-" + x.ID, State: "draft", Text: greetDraft[d.lang][x.ID[len(x.ID)-1]-'0']}
		}
	}
	if n == 0 {
		return errGone
	}
	if a.Do == desk.GreetSend {
		now := time.Now()
		s.Greetings = &desk.Line{Left: n, Soon: now.Add(10 * time.Second), By: now.Add(time.Duration(n) * 15 * time.Second)}
	}
	return nil
}
