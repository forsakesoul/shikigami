package words

import (
	"fmt"
	"strings"
)

// Answers are what the assistant answers a question with. app is the name of a
// chat app, and name what the user called somebody.
type Answers struct {
	// How it stands with one chat, by desk.State, or session: a session answers.
	Is        map[string]string
	BySession func(session string) string
	Trial     string
	// How it stands with one app.
	NotLinked, NoneIn, EveryIn, SignIn, Trouble func(app string) string
	SomeIn                                      func(app string, n int) string
	CoverIt, Connect, IsOn, IsOff               string
	WhichOne                                    string
	// Missing says that nothing was found and where that was looked for, by the
	// act. where: chat apps.
	Missing                    map[string]func(name, where string) string
	Silent                     func(apps string) string
	OnlyName, Left             string
	NoneWait, NoneDue, NoneDay func(name string) string
	Due                        func(n int) string
	// By the day: today, yesterday or week.
	Day                    map[string]func(n int) string
	Empty                  map[string]string
	Early, Report, Between string
	// Unsure: some app did not answer, so nobody knows. Again looks once more.
	Again  string
	Unsure func(name string) string
	// What a session does: OpenIt shows it, NewSession opens one for this, GiveIt
	// hands it to the one there is. Reads says what it will read then, by group
	// or person, and Job how it goes.
	OpenIt, NewSession, GiveIt, Opened, NotOpened string
	OfSession                                     func(name string) string
	Reads, Job                                    map[string]string
}

func two(format string) func(a, b string) string {
	return func(a, b string) string { return fmt.Sprintf(format, a, b) }
}

// orAll is about somebody, or about everybody where no name was said.
func orAll(one, all string) func(string) string {
	return func(name string) string {
		if name == "" {
			return all
		}
		return fmt.Sprintf(one, name)
	}
}

func appAndCount(one, many string) func(string, int) string {
	return func(app string, n int) string {
		if n == 1 && !strings.Contains(one, "%d") {
			return fmt.Sprintf(one, app)
		}
		return fmt.Sprintf(many, app, n)
	}
}

func missing(chat, person, matter, help string) map[string]func(string, string) string {
	return map[string]func(string, string) string{
		"covered": func(n, where string) string { return two(chat)(n, where) },
		"person":  func(n, _ string) string { return named(person)(n) },
		"matter":  func(n, _ string) string { return named(matter)(n) },
		"help":    func(string, string) string { return help },
	}
}

var answersZh = Answers{
	Is:        map[string]string{"covered": "值班在回", "session": "有一个会话在跟", "yours": "接管着，你刚自己回过，先让给你", "stuck": "接管着，但停住了，等你看一眼", "held": "接管停了", "off": "没有接管，也没有会话在跟"},
	BySession: named("会话「%s」在跟"), Trial: "还在试写：只写草稿，不发出去",
	NotLinked: named("没有。%s 还没连上"), NoneIn: named("没有。%s 上一个对话都没接管"), EveryIn: named("接管了，%s 的私聊都在接管"), SomeIn: appAndCount("%s 上接管了 %d 个对话", "%s 上接管了 %d 个对话"),
	SignIn: named("%s 的登录过期了，现在收不到消息"), Trouble: named("%s 出了问题，现在收不到消息"),
	CoverIt: "接管它", Connect: "去连接", IsOn: "已接管", IsOff: "没接管", WhichOne: "你指的是哪个人、哪个群，或者哪个软件？",
	Missing: missing("没有找到「%s」。查了%s", "没有找到「%s」。查了人脉和接管的对话", "没有查到「%s」。查了日报、日程和会话", "说明里没有写这个，答不了"), Silent: named("%s 没有回应，那边没查成"),
	OnlyName: "只知道名字，还没有别的资料", Left: "已离职", NoneWait: orAll("没有，「%s」没在等你", "没有人在等你"), NoneDue: orAll("没有定要问「%s」的事", "没有定什么时候要问谁"), NoneDay: named("没有和「%s」有关的"),
	Due:   oneOrMany("定了 1 件", "定了 %d 件"),
	Day:   map[string]func(int) string{"today": oneOrMany("今天有 1 件事", "今天有 %d 件事"), "yesterday": oneOrMany("昨天有 1 件事", "昨天有 %d 件事"), "week": oneOrMany("这周有 1 件事", "这周有 %d 件事")},
	Empty: map[string]string{"today": "今天还没有记下什么事", "yesterday": "昨天没有记下什么事", "week": "这周还没有记下什么事"}, Early: "日报还没整理好，过一阵再问", Report: "看日报", Between: "、",
	Again: "再查一次", Unsure: named("「%s」还没查完"),
	OpenIt: "打开会话", NewSession: "开个会话来做", GiveIt: "交给它做", Opened: "已经打开会话", NotOpened: "会话没有打开，再点一次试试", OfSession: named("会话「%s」"),
	Reads: map[string]string{"group": "会读这个群最近的消息，只为这一次", "person": "会读这个聊天最近的消息，只为这一次"},
	Job:   map[string]string{"working": "正在做", "idle": "停下来了，打开看看", "closed": "会话已经关了，没有说做完", "done": "做完了", "needs": "要你定", "over": "已经过去了"},
}

var answersEn = Answers{
	Is:        map[string]string{"covered": "Covered, Shikigami answers", "session": "A session follows it", "yours": "Covered, but you just wrote there yourself, so it is left to you for now", "stuck": "Covered, but it has stopped and needs a look from you", "held": "Covering was stopped", "off": "Not covered, and no session follows it"},
	BySession: named("The session “%s” follows it"), Trial: "Still a trial: drafts only, nothing is sent",
	NotLinked: named("No. %s is not connected"), NoneIn: named("No. Not one chat in %s is covered"), EveryIn: named("Yes, all direct chats in %s are covered"), SomeIn: appAndCount("1 chat in %s is covered", "%[2]d chats in %[1]s are covered"),
	SignIn: named("The %s login has expired, so no messages come in"), Trouble: named("%s has a problem, so no messages come in"),
	CoverIt: "Cover it", Connect: "Connect", IsOn: "Covered", IsOff: "Not covered", WhichOne: "Which person, group or app do you mean?",
	Missing: missing("“%s” was not found. Looked in %s", "“%s” was not found. Looked in People and in the covered chats", "Nothing found about “%s”. Looked in the reports, dates and sessions", "The manual says nothing about that"), Silent: named("%s did not answer, so it was not searched"),
	OnlyName: "Only the name is known so far", Left: "Has left the company", NoneWait: orAll("No, “%s” is not waiting for you", "Nobody is waiting for you"), NoneDue: orAll("Nothing is set to ask “%s”", "Nothing is set to be asked"), NoneDay: named("Nothing with “%s”"),
	Due:   oneOrMany("1 is set", "%d are set"),
	Day:   map[string]func(int) string{"today": oneOrMany("1 matter today", "%d matters today"), "yesterday": oneOrMany("1 matter yesterday", "%d matters yesterday"), "week": oneOrMany("1 matter this week", "%d matters this week")},
	Empty: map[string]string{"today": "Nothing noted today so far", "yesterday": "Nothing was noted yesterday", "week": "Nothing noted this week so far"}, Early: "The report is not ready yet. Ask again later", Report: "See the report", Between: ", ",
	Again: "Look again", Unsure: named("The search for “%s” is not finished"),
	OpenIt: "Open session", NewSession: "Open a session for it", GiveIt: "Let it do this", Opened: "Its session is open", NotOpened: "The session did not open. Try the button", OfSession: named("Session “%s”"),
	Reads: map[string]string{"group": "It will read the recent messages of this group, this one time", "person": "It will read the recent messages of this chat, this one time"},
	Job:   map[string]string{"working": "Working on it", "idle": "It has stopped, have a look", "closed": "The session was closed and did not say that it is done", "done": "Done", "needs": "You decide", "over": "This is over"},
}

var answersJa = Answers{
	Is:        map[string]string{"covered": "対応中。式神が返信しています", "session": "セッションが担当しています", "yours": "対応中ですが、先ほどご自身で返信したため、今はお任せしています", "stuck": "対応中ですが、止まっています。確認してください", "held": "対応は止めてあります", "off": "対応しておらず、担当のセッションもありません"},
	BySession: named("セッション「%s」が担当しています"), Trial: "まだお試し中です。下書きだけで、送信しません",
	NotLinked: named("いいえ。%s はまだ接続していません"), NoneIn: named("いいえ。%s で対応しているチャットはありません"), EveryIn: named("はい。%s の個人チャットすべてに対応しています"), SomeIn: appAndCount("%s で %d 件のチャットに対応中", "%s で %d 件のチャットに対応中"),
	SignIn: named("%s のログインが切れていて、メッセージが届きません"), Trouble: named("%s に問題があり、メッセージが届きません"),
	CoverIt: "対応する", Connect: "接続する", IsOn: "対応中", IsOff: "未対応", WhichOne: "どの人、グループ、アプリのことですか？",
	Missing: missing("「%s」は見つかりませんでした。探した場所：%s", "「%s」は見つかりませんでした。人脈と対応中のチャットを探しました", "「%s」は見つかりませんでした。日報、予定、セッションを探しました", "説明書に書かれていないため、答えられません"), Silent: named("%s から応答がなく、探せませんでした"),
	OnlyName: "名前のほかは、まだ分かりません", Left: "退職済み", NoneWait: orAll("いいえ、「%s」は待っていません", "誰も待っていません"), NoneDue: orAll("「%s」に聞く予定はありません", "誰かに聞く予定はありません"), NoneDay: named("「%s」に関するものはありません"),
	Due:   oneOrMany("予定は 1 件です", "予定は %d 件です"),
	Day:   map[string]func(int) string{"today": oneOrMany("今日は 1 件です", "今日は %d 件です"), "yesterday": oneOrMany("昨日は 1 件です", "昨日は %d 件です"), "week": oneOrMany("今週は 1 件です", "今週は %d 件です")},
	Empty: map[string]string{"today": "今日の記録はまだありません", "yesterday": "昨日の記録はありません", "week": "今週の記録はまだありません"}, Early: "日報はまだできていません。後でもう一度聞いてください", Report: "日報を見る", Between: "、",
	Again: "もう一度探す", Unsure: named("「%s」はまだ探し終えていません"),
	OpenIt: "セッションを開く", NewSession: "セッションを開いて任せる", GiveIt: "このセッションに任せる", Opened: "セッションを開きました", NotOpened: "セッションを開けませんでした。ボタンからもう一度どうぞ", OfSession: named("セッション「%s」"),
	Reads: map[string]string{"group": "このグループの最近のメッセージを読みます。今回だけです", "person": "このチャットの最近のメッセージを読みます。今回だけです"},
	Job:   map[string]string{"working": "作業中", "idle": "止まっています。開いて確認してください", "closed": "完了の報告がないまま、セッションが閉じられました", "done": "完了", "needs": "確認が必要です", "over": "終了した依頼です"},
}

var answersEs = Answers{
	Is:        map[string]string{"covered": "Cubierto: responde Shikigami", "session": "Lo sigue una sesión", "yours": "Cubierto, pero acabas de escribir tú, así que de momento te lo deja a ti", "stuck": "Cubierto, pero se ha parado y necesita que lo mires", "held": "Se dejó de cubrir", "off": "No se cubre y ninguna sesión lo sigue"},
	BySession: named("Lo sigue la sesión «%s»"), Trial: "Aún en prueba: solo borradores, no se envía nada",
	NotLinked: named("No. %s no está conectado"), NoneIn: named("No. No se cubre ningún chat de %s"), EveryIn: named("Sí, se cubren todos los chats directos de %s"), SomeIn: appAndCount("Se cubre 1 chat de %s", "Se cubren %[2]d chats de %[1]s"),
	SignIn: named("La sesión de %s ha caducado y no llegan mensajes"), Trouble: named("%s tiene un problema y no llegan mensajes"),
	CoverIt: "Cubrirlo", Connect: "Conectar", IsOn: "Cubierto", IsOff: "Sin cubrir", WhichOne: "¿A qué persona, grupo o aplicación te refieres?",
	Missing: missing("No se encontró «%s». Se buscó en %s", "No se encontró «%s». Se buscó en Personas y en los chats cubiertos", "No hay nada sobre «%s». Se buscó en los informes, las fechas y las sesiones", "El manual no dice nada de eso"), Silent: named("%s no respondió, así que ahí no se buscó"),
	OnlyName: "Por ahora solo se sabe el nombre", Left: "Ya no trabaja en la empresa", NoneWait: orAll("No, «%s» no te espera", "Nadie te espera"), NoneDue: orAll("No hay nada previsto para preguntar a «%s»", "No hay nada previsto para preguntar"), NoneDay: named("Nada con «%s»"),
	Due:   oneOrMany("Hay 1 prevista", "Hay %d previstas"),
	Day:   map[string]func(int) string{"today": oneOrMany("1 asunto hoy", "%d asuntos hoy"), "yesterday": oneOrMany("1 asunto ayer", "%d asuntos ayer"), "week": oneOrMany("1 asunto esta semana", "%d asuntos esta semana")},
	Empty: map[string]string{"today": "Hoy aún no hay nada anotado", "yesterday": "Ayer no se anotó nada", "week": "Esta semana aún no hay nada anotado"}, Early: "El informe aún no está listo. Pregunta más tarde", Report: "Ver el informe", Between: ", ",
	Again: "Buscar otra vez", Unsure: named("Aún no se terminó de buscar «%s»"),
	OpenIt: "Abrir la sesión", NewSession: "Abrir una sesión para esto", GiveIt: "Que lo haga ella", Opened: "Su sesión está abierta", NotOpened: "La sesión no se abrió. Prueba con el botón", OfSession: named("Sesión «%s»"),
	Reads: map[string]string{"group": "Leerá los mensajes recientes de este grupo, solo esta vez", "person": "Leerá los mensajes recientes de este chat, solo esta vez"},
	Job:   map[string]string{"working": "En ello", "idle": "Se ha parado, échale un vistazo", "closed": "La sesión se cerró sin decir que terminó", "done": "Hecho", "needs": "Decides tú", "over": "Esto ya pasó"},
}
