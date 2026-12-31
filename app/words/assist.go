package words

import (
	"fmt"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Assist is the conversation with the assistant. What it did comes as kinds and
// names; the sentences are all here.
type Assist struct {
	Title, Hint, Send, Working, Lost, Unsent, SendAgain string
	Hello, HelloSub                                     string
	// Ask are the sentences to tap: who waits, who is covered, pause, go on.
	// test/assistant.test.ts checks that they are understood without an AI.
	Ask [4]string
	// AskCover and AskHold are sentences to tap with somebody's name in them.
	AskCover, AskHold func(name string) string
	// Did and Already are by the act: hold, cover, pause, resume or skip.
	Did, Already                       map[string]func(name string) string
	Undone, Moved                      string
	Which, Nobody                      func(name string) string
	Agreed, NotDone, Late, Failed      string
	Unclear, Slow, NoAI, Instead, Page string
	// Newer is an answer that this app cannot show yet. OnPage and InApp say
	// where it is done what the assistant cannot, and ToApp leads there.
	Newer                string
	OnPage, InApp, ToApp func(name string) string
	Progress
	// Later: a time, a condition or an exception. Nothing was changed.
	Later                   string
	None, WhilePaused, Gone string
	AllIn                   map[desk.App]string
	CoveredN, More          func(n int) string
	Old                     func(ago string) string
	// On says which Mac it is about, for somebody with several.
	On func(mac string) string
	Answers
	Aloud Aloud
}

// Progress are the steps of an answer, as they are done.
type Progress struct {
	Queue, Reading    string
	Read              func(things int) string
	Find              func(app, name string) string
	Matter, Give      func(name string) string
	Help, Unfinished  string
	Took, SoFar, Secs func(seconds int) string
}

func secondsOf(format string) func(int) string {
	return func(n int) string { return fmt.Sprintf(format, n) }
}

var assistZh = Assist{
	Title: "助手", Hint: "问一句，或者让它做一件事", Send: "发送", Working: "正在处理…", Lost: "没有做完。先看看现在的状态，需要的话再说一次。", Unsent: "没有发到 Mac", SendAgain: "重新发送",
	Hello: "想知道什么，直接说", HelloSub: "可以问某个人或群接管没有、某件事到哪了、昨天办了什么、某人是谁，或者怎么用式神。也可以让它停掉或恢复接管、全部暂停。",
	Ask: [4]string{"谁在等我", "接管了谁", "全部暂停", "恢复值班"}, AskCover: named("接管 %s"), AskHold: named("停止接管 %s"),
	Did:     map[string]func(string) string{"hold": named("已停止接管「%s」，AI 进不去"), "cover": named("已接管「%s」"), "pause": fixed("已全部暂停"), "resume": fixed("已恢复值班"), "skip": named("「%s」不用回，已收起")},
	Already: map[string]func(string) string{"hold": named("本来就没有接管「%s」"), "cover": named("「%s」已经在接管"), "pause": fixed("现在就是全部暂停"), "resume": fixed("没有暂停，值班照常")},
	Undone:  "已撤销", Moved: "后来又改过，没有撤销", Which: named("有几个「%s」，是哪一个？"), Nobody: named("没有找到「%s」"),
	Agreed: "已确认", NotDone: "没有做", Late: "超过两分钟没确认，没有做。需要的话再说一次。", Failed: "没有做成，什么都没改",
	Unclear: "没有听懂。换个说法，或者点下面的。", Slow: "{AI} 太久没有回应", NoAI: "{AI} 出错了", Instead: "没有它，只听得懂简单的说法，比如「停止接管 某某」。下面的按钮、确认和撤销照样能用。", Page: "这件事助手还不会", Later: "还不能定时间、带条件，或者把谁除外，所以什么都没改。可以现在就停，要恢复时再说一声。",
	None: "现在没有接管谁", WhilePaused: "现在是全部暂停，都不会自动回", Gone: "已经不在等了",
	AllIn: map[desk.App]string{desk.Lark: "整个飞书都在接管", desk.WeChat: "微信私聊都在接管"}, CoveredN: oneOrMany("正在接管 1 个对话", "正在接管 %d 个对话"), More: oneOrMany("还有 1 个", "还有 %d 个"),
	Old: named("连不上 Mac，这是%s的内容。现在说的话发不过去，什么都不会改。"), On: named("在「%s」上"), Answers: answersZh, Aloud: aloudZh,
	Newer: "更新 App 以后能看到这个回答", OnPage: named("在「%s」页里做"), InApp: named("要去%s里做"), ToApp: named("打开%s"),
	Progress: Progress{Queue: "等前面的先做完", Reading: "正在听懂", Read: oneOrMany("听懂了", "听懂了，有 %d 件事"), Find: two("在%s里找「%s」"), Matter: named("在查「%s」"), Give: named("正在交给跟「%s」的会话"), Help: "在翻说明", Unfinished: "没查完", Took: secondsOf("用了 %d 秒"), SoFar: secondsOf("已用 %d 秒"), Secs: secondsOf("%d 秒")},
}

var assistEn = Assist{
	Title: "Assistant", Hint: "Ask, or say what to do", Send: "Send", Working: "Working on it…", Lost: "This was not finished. Look at how things are now, and say it again if needed.", Unsent: "Did not reach the Mac", SendAgain: "Send again",
	Hello: "Just say what you want to know", HelloSub: "Ask whether a person or group is covered, how far something is, what was done yesterday, who somebody is, or how to use Shikigami. It can also stop or start covering somebody, or pause everything.",
	Ask: [4]string{"Who is waiting for me?", "Who is covered?", "Pause everything", "Resume"}, AskCover: named("Cover %s"), AskHold: named("Stop covering %s"),
	Did:     map[string]func(string) string{"hold": named("Stopped covering “%s”. No AI gets in"), "cover": named("Covering “%s”"), "pause": fixed("Everything is paused"), "resume": fixed("On duty again"), "skip": named("“%s” needs no reply, put away")},
	Already: map[string]func(string) string{"hold": named("“%s” was not covered"), "cover": named("“%s” is covered already"), "pause": fixed("Everything is paused already"), "resume": fixed("Nothing is paused")},
	Undone:  "Undone", Moved: "It was changed since, so it was not undone", Which: named("There are several “%s”. Which one?"), Nobody: named("Nobody found by “%s”"),
	Agreed: "Confirmed", NotDone: "Not done", Late: "Not confirmed within two minutes, so not done. Say it again if needed.", Failed: "That did not work. Nothing was changed",
	Unclear: "I did not get that. Say it in other words, or tap one below.", Slow: "{AI} took too long", NoAI: "{AI} had an error", Instead: "Without it only simple sentences are understood, such as “stop covering Alex”. The buttons below, confirming and undoing still work.", Page: "The assistant cannot do that yet", Later: "I cannot set a time, add a condition or leave somebody out yet, so nothing was changed. I can stop right now, and you tell me when to go on.",
	None: "Nobody is covered now", WhilePaused: "Everything is paused, so nobody gets an answer", Gone: "No longer waiting",
	AllIn: map[desk.App]string{desk.Lark: "All of Lark is covered", desk.WeChat: "All direct chats in WeChat are covered"}, CoveredN: oneOrMany("Covering 1 chat", "Covering %d chats"), More: oneOrMany("1 more", "%d more"),
	Old: named("The Mac cannot be reached. This is from %s. Nothing you say now gets there, and nothing changes."), On: named("On “%s”"), Answers: answersEn, Aloud: aloudEn,
	Newer: "Update the app to see this answer", OnPage: named("It is done on the page “%s”"), InApp: named("It is done in %s"), ToApp: named("Open %s"),
	Progress: Progress{Queue: "Waiting for what came first", Reading: "Working out what you mean", Read: oneOrMany("Understood", "Understood: %d things"), Find: two("Looking in %s for “%s”"), Matter: named("Looking up “%s”"), Give: named("Handing it to the session of “%s”"), Help: "Looking in the manual", Unfinished: "not finished", Took: secondsOf("Took %d s"), SoFar: secondsOf("%d s so far"), Secs: secondsOf("%d s")},
}

var assistJa = Assist{
	Title: "アシスタント", Hint: "質問や、頼みたいことをどうぞ", Send: "送信", Working: "処理しています…", Lost: "最後まで終わりませんでした。今の状態を確認し、必要ならもう一度どうぞ。", Unsent: "Mac に届いていません", SendAgain: "もう一度送る",
	Hello: "知りたいことをそのままどうぞ", HelloSub: "人やグループに対応しているか、あの件はどこまで進んだか、昨日は何をしたか、この人は誰か、式神の使い方などを聞けます。対応の停止と再開、すべての一時停止も頼めます。",
	Ask: [4]string{"誰が待っていますか", "誰に対応していますか", "すべて一時停止", "再開"}, AskCover: named("%sさんへの対応を始めて"), AskHold: named("%sさんへの対応を止めて"),
	Did:     map[string]func(string) string{"hold": named("「%s」への対応を止めました。AI は入れません"), "cover": named("「%s」に対応しています"), "pause": fixed("すべて一時停止しました"), "resume": fixed("再開しました"), "skip": named("「%s」は返信不要にしました")},
	Already: map[string]func(string) string{"hold": named("「%s」にはもともと対応していません"), "cover": named("「%s」にはすでに対応しています"), "pause": fixed("すでに一時停止中です"), "resume": fixed("一時停止していません")},
	Undone:  "取り消しました", Moved: "その後に変更されたため、取り消していません", Which: named("「%s」が複数あります。どれですか？"), Nobody: named("「%s」は見つかりませんでした"),
	Agreed: "確認済み", NotDone: "実行していません", Late: "2 分以内に確認がなかったため、実行していません。必要ならもう一度どうぞ。", Failed: "できませんでした。何も変わっていません",
	Unclear: "うまく聞き取れませんでした。言い方を変えるか、下から選んでください。", Slow: "{AI} の応答に時間がかかりすぎました", NoAI: "{AI} でエラーが起きました", Instead: "AI なしでは「林さんの対応を止めて」のような簡単な文だけ分かります。下のボタン、確認、取り消しは使えます。", Page: "アシスタントではまだできません", Later: "時刻を決めたり、条件を付けたり、誰かを除いたりすることはまだできないため、何も変えていません。今すぐ止めることはできます。再開するときにまた言ってください。",
	None: "今は誰にも対応していません", WhilePaused: "すべて一時停止中のため、自動返信はしません", Gone: "もう待っていません",
	AllIn: map[desk.App]string{desk.Lark: "Lark 全体に対応しています", desk.WeChat: "WeChat の個人チャットすべてに対応しています"}, CoveredN: oneOrMany("1 件のチャットに対応中", "%d 件のチャットに対応中"), More: oneOrMany("ほか 1 件", "ほか %d 件"),
	Old: named("Mac につながりません。%sの内容です。今は送れず、何も変わりません。"), On: named("対象：「%s」"), Answers: answersJa, Aloud: aloudJa,
	Newer: "アプリを更新すると、この答えが見られます", OnPage: named("「%s」のページで行います"), InApp: named("%s で行います"), ToApp: named("%s を開く"),
	Progress: Progress{Queue: "先の依頼が終わるのを待っています", Reading: "内容を読み取っています", Read: oneOrMany("分かりました", "分かりました。%d 件あります"), Find: two("%s で「%s」を探しています"), Matter: named("「%s」を調べています"), Give: named("「%s」の担当セッションに渡しています"), Help: "説明書を調べています", Unfinished: "終わりませんでした", Took: secondsOf("%d 秒かかりました"), SoFar: secondsOf("%d 秒経過"), Secs: secondsOf("%d 秒間")},
}

var assistEs = Assist{
	Title: "Asistente", Hint: "Pregunta o pide algo", Send: "Enviar", Working: "En ello…", Lost: "No se terminó. Mira cómo está todo ahora y dilo otra vez si hace falta.", Unsent: "No llegó al Mac", SendAgain: "Enviar otra vez",
	Hello: "Di lo que quieres saber", HelloSub: "Pregunta si se cubre a una persona o un grupo, cómo va un asunto, qué se hizo ayer, quién es alguien o cómo se usa Shikigami. También puede dejar de cubrir a alguien, volver a hacerlo o pausar todo.",
	Ask: [4]string{"Quién me espera", "A quién cubres", "Pausar todo", "Reanudar"}, AskCover: named("Cubre a %s"), AskHold: named("Deja de cubrir a %s"),
	Did:     map[string]func(string) string{"hold": named("Ya no se cubre «%s». Ninguna IA entra"), "cover": named("Cubriendo «%s»"), "pause": fixed("Todo en pausa"), "resume": fixed("De guardia otra vez"), "skip": named("«%s» no necesita respuesta, guardado")},
	Already: map[string]func(string) string{"hold": named("«%s» no se cubría"), "cover": named("«%s» ya se cubre"), "pause": fixed("Todo está ya en pausa"), "resume": fixed("No hay nada en pausa")},
	Undone:  "Deshecho", Moved: "Se cambió después, así que no se deshizo", Which: named("Hay varios «%s». ¿Cuál?"), Nobody: named("No se encontró «%s»"),
	Agreed: "Confirmado", NotDone: "No se hizo", Late: "No se confirmó en dos minutos, así que no se hizo. Dilo otra vez si hace falta.", Failed: "No funcionó. No se cambió nada",
	Unclear: "No lo he entendido. Dilo de otra forma o toca una de abajo.", Slow: "{AI} tardó demasiado", NoAI: "{AI} dio un error", Instead: "Sin ella solo se entienden frases sencillas, como «deja de cubrir a Alex». Los botones de abajo, confirmar y deshacer siguen funcionando.", Page: "El asistente aún no sabe hacer eso", Later: "Aún no se puede con hora, condición o excepción, así que no se cambió nada. Se puede parar ahora mismo, y tú dices cuándo seguir.",
	None: "Ahora no se cubre a nadie", WhilePaused: "Todo está en pausa, así que nadie recibe respuesta", Gone: "Ya no espera",
	AllIn: map[desk.App]string{desk.Lark: "Se cubre todo Lark", desk.WeChat: "Se cubren todos los chats directos de WeChat"}, CoveredN: oneOrMany("Cubriendo 1 chat", "Cubriendo %d chats"), More: oneOrMany("1 más", "%d más"),
	Old: named("No se llega al Mac. Esto es de %s. Lo que digas ahora no llega y no cambia nada."), On: named("En «%s»"), Answers: answersEs, Aloud: aloudEs,
	Newer: "Actualiza la aplicación para ver esta respuesta", OnPage: named("Se hace en la página «%s»"), InApp: named("Se hace en %s"), ToApp: named("Abrir %s"),
	Progress: Progress{Queue: "Esperando a lo anterior", Reading: "Entendiendo lo que pides", Read: oneOrMany("Entendido", "Entendido: %d cosas"), Find: two("Buscando en %s «%s»"), Matter: named("Buscando «%s»"), Give: named("Pasándolo a la sesión de «%s»"), Help: "Mirando en el manual", Unfinished: "sin terminar", Took: secondsOf("Tardó %d s"), SoFar: secondsOf("%d s hasta ahora"), Secs: secondsOf("%d s")},
}
