package demo

import (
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

func waitings(scene Scene, now time.Time, lang string) []desk.Wait {
	n, w := cast[lang], waitSaid[lang]
	ago := func(m int) time.Time { return now.Add(-time.Duration(m) * time.Minute) }
	var out []desk.Wait
	if scene != NoLark && scene != Fresh {
		out = append(out,
			desk.Wait{ID: "o2", App: desk.Lark, Scope: desk.Person, Name: n["o2"], Peer: "o2", Text: w[0], Type: "text", At: ago(95), From: ago(130)},
			desk.Wait{ID: "c3", App: desk.Lark, Scope: desk.Group, Name: n["c3"], Who: n["c4"], Text: w[1], Type: "text", At: ago(52), From: ago(52)},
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
