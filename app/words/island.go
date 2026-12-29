package words

import "fmt"

// Island is what hangs from the top of the screen while something waits.
type Island struct {
	Wait, Others            func(n int) string
	Final, Send             func(string) string
	Act, Halted             string
	Go, Back, ReadAll, Done string
}

var islandZh = Island{
	Wait:   func(n int) string { return fmt.Sprintf("%d 件事等你", n) },
	Others: func(n int) string { return fmt.Sprintf("另外还有 %d 件", n) },
	Final:  named("撤不回：%s"), Send: named("想在「%s」发消息"),
	Act: "想做一件事", Halted: "被 AI 自己的检查拦下，要你在它的标签里说一句",
	Go: "去看看", Back: "返回", ReadAll: "往下看完才能同意", Done: "都处理完了",
}

var islandEn = Island{
	Wait: func(n int) string {
		if n == 1 {
			return "1 thing waits for you"
		}
		return fmt.Sprintf("%d things wait for you", n)
	},
	Others: func(n int) string { return fmt.Sprintf("%d more", n) },
	Final:  named("Cannot be undone: %s"), Send: named("wants to write in “%s”"),
	Act: "wants to do something", Halted: "stopped by the AI’s own check; needs your word in its tab",
	Go: "Take a look", Back: "Back", ReadAll: "Read to the end to agree", Done: "All done",
}

var islandJa = Island{
	Wait:   func(n int) string { return fmt.Sprintf("%d 件が返事待ちです", n) },
	Others: func(n int) string { return fmt.Sprintf("ほかに %d 件", n) },
	Final:  named("元に戻せません：%s"), Send: named("「%s」に送信しようとしています"),
	Act: "確認してほしいことがあります", Halted: "AI 自身のチェックで停止。タブでひとこと必要です",
	Go: "見に行く", Back: "戻る", ReadAll: "最後まで読むと承認できます", Done: "すべて片づきました",
}

var islandEs = Island{
	Wait: func(n int) string {
		if n == 1 {
			return "1 asunto te espera"
		}
		return fmt.Sprintf("%d asuntos te esperan", n)
	},
	Others: func(n int) string { return fmt.Sprintf("%d más", n) },
	Final:  named("No se puede deshacer: %s"), Send: named("quiere escribir en «%s»"),
	Act: "quiere hacer algo", Halted: "la paró la comprobación de la IA; necesita tu palabra en su pestaña",
	Go: "Ver", Back: "Volver", ReadAll: "Lee hasta el final para aceptar", Done: "Todo listo",
}
