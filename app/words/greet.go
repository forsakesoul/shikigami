package words

import "fmt"

// Greet is about New Year greetings that are answered together.
type Greet struct {
	Title, Write, Send, Soon func(n int) string
	Left                     func(n int, by string) string
	Stop, Tick, Why, Queued  string
	Mass, Unnamed, Alike     string
}

func leftBy(format string) func(int, string) string {
	return func(n int, by string) string { return fmt.Sprintf(format, n, by) }
}

func greetsOf(format string) func(int) string {
	return func(n int) string { return fmt.Sprintf(format, n) }
}

var greetZh = Greet{
	Title: greetsOf("祝福 %d"), Write: greetsOf("给 %d 条写草稿"), Send: greetsOf("发出勾选的 %d 条"), Soon: greetsOf("%d 条，10 秒后开始发"), Left: leftBy("还剩 %d 条，大概 %s 发完。关掉 App 也会接着发"),
	Stop: "停下", Queued: "排着队，会自己发", Tick: "回复", Why: "草稿按你们的关系和平时的称呼写，看过、改过再发。没勾的不发。",
	Mass: "像群发", Unnamed: "没记过怎么称呼，草稿里没写称呼", Alike: "和另一条很像",
}

var greetEn = Greet{
	Title: greetsOf("New Year greetings: %d"), Write: greetsOf("Draft %d replies"), Send: greetsOf("Send the %d ticked"), Soon: greetsOf("%d start to go out in 10 seconds"), Left: leftBy("%d left, done at about %s, also with the app closed"),
	Stop: "Stop", Queued: "In line, it goes out by itself", Tick: "Reply to", Why: "Drafts go by what somebody is to you and what you call them. Read and change them first. Without a tick nothing is sent.",
	Mass: "looks sent to many", Unnamed: "not noted what you call them, so the draft has no name", Alike: "nearly the same as another one",
}

var greetJa = Greet{
	Title: greetsOf("新年の挨拶 %d 件"), Write: greetsOf("%d 件の下書きを頼む"), Send: greetsOf("選んだ %d 件を送る"), Soon: greetsOf("%d 件を 10 秒後に送り始めます"), Left: leftBy("残り %d 件、%s ごろ完了。アプリを閉じても続きます"),
	Stop: "止める", Queued: "順番待ち。自動で送ります", Tick: "返信する", Why: "下書きは相手との関係と普段の呼び方に合わせます。読んで直してから送ってください。選んでいない相手には送りません。",
	Mass: "一斉送信のようです", Unnamed: "呼び方の記録がないため、下書きに名前は入れていません", Alike: "ほかの下書きとほぼ同じです",
}

var greetEs = Greet{
	Title: greetsOf("Felicitaciones: %d"), Write: greetsOf("Redactar %d respuestas"), Send: greetsOf("Enviar las %d marcadas"), Soon: greetsOf("%d empiezan a salir en 10 segundos"), Left: leftBy("Quedan %d, hasta las %s más o menos, también con la app cerrada"),
	Stop: "Parar", Queued: "En cola, sale sola", Tick: "Responder a", Why: "Los borradores siguen vuestra relación y cómo sueles llamar a cada persona. Léelos y cámbialos antes. Sin marca no se envía nada.",
	Mass: "parece enviado a muchos", Unnamed: "no consta cómo llamas a esta persona, así que va sin nombre", Alike: "casi igual que otra",
}
