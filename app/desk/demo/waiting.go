package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// The words of who waits, by language: a question, one in a
// group, one in WeChat, and thanks.
var waitSaid = map[string][4]string{
	"zh-Hans": {"8 月的流水对完了吗？我下午 4 点要把月报交上去", "导出字段再加一列币种，你看行不行？", "周六徒步还去不去，我好订车", "谢谢，收到了"},
	"en":      {"Is the August ledger done? I hand in the monthly report at 4", "Could the export get one more column for the currency?", "Are you coming on Saturday? I am booking the car", "Thanks, got it"},
	"ja":      {"8 月分の照合は終わりましたか？16 時に月報を提出します", "エクスポートに通貨の列を 1 つ足してもいいですか？", "土曜のハイキングは来ますか？車を予約します", "ありがとうございます"},
	"es":      {"¿Está el registro de agosto? Entrego el informe a las 4", "¿Puede llevar la exportación una columna más con la moneda?", "¿Vienes el sábado? Voy a reservar el coche", "Gracias"},
}

// What the AI writes to them. Where it cannot know, it says why.
var waitDraft = map[string]map[string]desk.Answer{
	"zh-Hans": {"o2": {Text: "还差最后几笔，3 点半前对完发你"}, "c3": {Text: "可以，加在金额后面吧"}, "o3": {Why: "对方发的是图片，要你看过再说"}, "o8": {Why: "去不去要你定"}},
	"en":      {"o2": {Text: "A few entries are left. You get it by 3:30"}, "c3": {Text: "Fine, put it after the amount"}, "o3": {Why: "they sent a picture, look at it first"}, "o8": {Why: "whether you go is up to you"}},
	"ja":      {"o2": {Text: "あと数件です。15 時半までに送ります"}, "c3": {Text: "大丈夫です。金額の後ろに足してください"}, "o3": {Why: "画像が届いています。先に見てください"}, "o8": {Why: "行くかどうかはご自身で決めてください"}},
	"es":      {"o2": {Text: "Faltan unas pocas entradas. Lo tienes antes de las 3:30"}, "c3": {Text: "Sí, ponla después del importe"}, "o3": {Why: "envió una imagen, mírala antes"}, "o8": {Why: "si vas o no lo decides tú"}},
}

// sent ends the ten seconds: the chat waits no longer, unless it was undone.
func (d *Service) sent(id string) {
	d.mu.Lock()
	d.s.Waiting = slices.DeleteFunc(slices.Clone(d.s.Waiting), func(w desk.Wait) bool {
		return w.ID == id && w.Answer != nil && w.Answer.State == "sending"
	})
	d.mu.Unlock()
	d.changed()
}

func waitings(scene Scene, now time.Time, lang string) []desk.Wait {
	n, w := cast[lang], waitSaid[lang]
	ago := func(m int) time.Time { return now.Add(-time.Duration(m) * time.Minute) }
	var out []desk.Wait
	if scene != NoLark && scene != Fresh {
		out = append(out,
			desk.Wait{ID: "o2", App: desk.Lark, Scope: desk.Person, Name: n["o2"], Peer: "o2", Text: w[0], Type: "text", At: ago(95), From: ago(130), Given: &desk.Given{Name: n["s1"], At: ago(95), State: "working", Session: "s1"}},
			desk.Wait{ID: "c3", App: desk.Lark, Scope: desk.Group, Name: n["c3"], Who: n["c4"], Text: w[1], Type: "text", At: ago(52), From: ago(52), Given: &desk.Given{Name: n["s3"], At: ago(51), State: "closed"}},
			desk.Wait{ID: "o3", App: desk.Lark, Scope: desk.Person, Name: n["o3"], Peer: "o3", Type: "image", At: ago(20), From: ago(20)})
	}
	if scene != Fresh {
		out = append(out, desk.Wait{ID: "o8", App: desk.WeChat, Scope: desk.Person, Name: n["o8"], Peer: "wechat:o8", Text: w[2], Type: "text", At: ago(9), From: ago(14)})
	}
	if scene != NoLark && scene != Fresh {
		out = append(out, desk.Wait{ID: "c5", App: desk.Lark, Scope: desk.Person, Name: n["c5"], Peer: "p3", Text: w[3], Type: "text", At: ago(66), From: ago(66), Idle: "thanks"})
	}
	return append([]desk.Wait{}, out...)
}
