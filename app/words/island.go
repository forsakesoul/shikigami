package words

import "fmt"

// Island is what hangs from the top of the screen while something waits.
type Island struct {
	Wait, Others            func(n int) string
	Final, Send             func(string) string
	Act, Halted             string
	Go, Back, ReadAll, Done string
	// Awaits is said of a session that ended its turn and needs the user.
	Awaits string
	// While nothing waits: whom an answer is written for, whom one went to, and
	// what the numbers are of.
	Writing                func(name string) string
	WritingMore            func(name string, more int) string
	Replied                string
	Today, Chats, Sessions string
	Decide                 func(n int) string
	// People is how many got an answer one after the other, and SeeToday leads
	// from what waits to the numbers of the day.
	People   func(n int) string
	SeeToday string
}

var islandZh = Island{
	Wait:   func(n int) string { return fmt.Sprintf("%d 件事等你", n) },
	Others: func(n int) string { return fmt.Sprintf("另外还有 %d 件", n) },
	Final:  named("撤不回：%s"), Send: named("想在「%s」发消息"),
	Act: "想做一件事", Halted: "被 AI 自己的检查拦下，要你在它的标签里说一句",
	Go: "去看看", Back: "返回", ReadAll: "往下看完才能同意", Done: "都处理完了",
	People: func(n int) string { return fmt.Sprintf("%d 人", n) }, SeeToday: "看今天",
	Awaits: "停下来等你", Writing: named("正在给%s写回复"), WritingMore: func(who string, n int) string {
		return fmt.Sprintf("正在给%s写回复，另外还有 %d 个", who, n)
	}, Replied: "回了",
	Today: "今天回了", Chats: "聊天等你回", Sessions: "会话在干活", Decide: func(n int) string { return fmt.Sprintf("%d 件事等你决定", n) },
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
	People: func(n int) string { return fmt.Sprintf("%d people", n) }, SeeToday: "See today",
	Awaits: "stopped and waits for you", Writing: named("Writing to %s"), WritingMore: func(who string, n int) string { return fmt.Sprintf("Writing to %s and %d more", who, n) }, Replied: "Replied",
	Today: "sent today", Chats: "chats for you", Sessions: "at work",
	Decide: func(n int) string {
		if n == 1 {
			return "1 thing for you to decide"
		}
		return fmt.Sprintf("%d things for you to decide", n)
	},
}

var islandJa = Island{
	Wait:   func(n int) string { return fmt.Sprintf("%d 件が返事待ちです", n) },
	Others: func(n int) string { return fmt.Sprintf("ほかに %d 件", n) },
	Final:  named("元に戻せません：%s"), Send: named("「%s」に送信しようとしています"),
	Act: "確認してほしいことがあります", Halted: "AI 自身のチェックで停止。タブでひとこと必要です",
	Go: "見に行く", Back: "戻る", ReadAll: "最後まで読むと承認できます", Done: "すべて片づきました",
	People: func(n int) string { return fmt.Sprintf("%d 人", n) }, SeeToday: "今日の様子",
	Awaits: "止まって返事を待っています", Writing: named("%s に返信を書いています"), WritingMore: func(who string, n int) string {
		return fmt.Sprintf("%s ほか %d 件に返信を書いています", who, n)
	}, Replied: "返信済み",
	Today: "今日の返信", Chats: "返信待ち", Sessions: "作業中", Decide: func(n int) string { return fmt.Sprintf("判断待ちが %d 件", n) },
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
	People: func(n int) string { return fmt.Sprintf("%d personas", n) }, SeeToday: "Ver el día",
	Awaits: "se detuvo y te espera", Writing: named("Escribiendo a %s"), WritingMore: func(who string, n int) string { return fmt.Sprintf("Escribiendo a %s y %d más", who, n) }, Replied: "Enviado",
	Today: "enviados hoy", Chats: "te esperan", Sessions: "trabajando",
	Decide: func(n int) string {
		if n == 1 {
			return "1 asunto por decidir"
		}
		return fmt.Sprintf("%d asuntos por decidir", n)
	},
}
