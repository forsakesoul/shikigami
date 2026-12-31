package words

// Decide is what the sessions of others ask the user.
type Decide struct {
	Sub, Best, Write, Send, Skip string
	Set                          string // done, where nothing goes out
	Title, Otherwise             func(string) string
}

var decideZh = Decide{
	Sub: "你点的答复会从你的飞书回给对方", Best: "对方建议", Write: "自己写一句", Send: "发出", Skip: "不用管", Set: "记下了",
	Title: named("替 %s 决定"), Otherwise: named("不答的话：%s"),
}

var decideEn = Decide{
	Sub: "Your answer goes to them from your own Lark", Best: "advised", Write: "Write your own answer", Send: "Send", Skip: "Skip", Set: "Noted",
	Title: named("Decide for %s"), Otherwise: named("Without an answer: %s"),
}

var decideJa = Decide{
	Sub: "選んだ答えは、あなたの Lark から相手に返信されます", Best: "おすすめ", Write: "自分で書く", Send: "送る", Skip: "対応しない", Set: "変更しました",
	Title: named("%s さんの代わりに決める"), Otherwise: named("返事がない場合: %s"),
}

var decideEs = Decide{
	Sub: "Tu respuesta le llega desde tu propio Lark", Best: "recomendado", Write: "Escribe tu respuesta", Send: "Enviar", Skip: "Omitir", Set: "Anotado",
	Title: named("Decide por %s"), Otherwise: named("Sin respuesta: %s"),
}
