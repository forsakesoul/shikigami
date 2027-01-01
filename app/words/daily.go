package words

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/egoist/mygo/i18n"
)

// Daily is the daily report.
type Daily struct {
	Title, Short                     string
	Done, Open, Decided, Life        string
	N, Did, SentN                    func(n int) string
	Waits, By, Said, SoFar, Since    func(string) string
	WaitsYou, Going, Yes, No, Now    string
	Between                          func(from, to string) string
	Making, Unmade                   string
	Quiet, QuietToday, QuietSub      string
	About, Copy, Copied              string
	Old, NotKept, NotKeptSub, Failed string
	Earlier, Later                   string
	// What sessions did without asking.
	Steps, StepsSub, Unnamed string
	// What the user never answered.
	Lapsed, LapsedSub string
	// By project, person or group: what each is called, what belongs to none,
	// and those that do not show yet.
	Work         string
	Splits, Rest [3]string
	ReportOf     func(name string) string
	// The report of one of them, and the way to it from elsewhere.
	Recent, Before, Next   string
	Mine, Besides, LifeSub string
	// Meetings are the recorded ones.
	Meetings string
	// What became of it since: when it ended, and what shows it.
	Finish, NotYet, NoNews, Finished, NotFinished string
	EndedOn, Answered, Basis, LastHeard           func(string) string
	EndedBy                                       map[string]func(from string) string
	// A day or a week, and what each cell of the weeks is called.
	Spans                            [2]string
	SevenDays, ThisWeek, LastWeek    string
	WeekTitle, QuietWeek, MakingWeek string
	Smaller, SmallerSub, OpenSub     string
	// Stages is how far a change got, said after its sentence unless one of
	// StageSaid, with | between them, is in that already. Comma and Stop join them.
	Stages      map[string]string
	StageSaid   map[string]string
	Comma, Stop string
	Commit      func(string) string
	// Kept says how many a copy leaves out.
	Kept func(int) string
	// First is the day a week begins with.
	First time.Weekday
}

// The day, the month and the short name of a weekday as a language writes them.
func DayOf(tag string, t time.Time) string {
	if tag == "zh-Hans" { // CLDR writes 12月28日周一, which is hard to read
		return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "MMMd"}) + " " + i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "E"})
	}
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "MMMEd"})
}

// ShortDate is the day and the month in figures.
func ShortDate(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "Md"})
}
func MonthOf(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "yMMMM"})
}
func WeekdayOf(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "EEEEE"})
}

var dailyZh = Daily{
	Spans: [2]string{"一天", "一周"}, SevenDays: "近 7 天", ThisWeek: "这周", LastWeek: "上周", WeekTitle: "工作总结", QuietWeek: "这几天没有事要汇报", MakingWeek: "正在合成一份总结，先看每天的",
	Stages:    map[string]string{"live": "已上线", "test": "已上测试", "merged": "已合并", "branch": "没合并"},
	StageSaid: map[string]string{"live": "上线|发布", "test": "上测试|测试环境", "merged": "合并|合入", "branch": "合并|合入"}, Comma: "，", Stop: "。",
	Commit: func(x string) string { return "提交：" + x }, Smaller: "其他小事", SmallerSub: "总结里没写进去的", OpenSub: "记在「手上的事」里的",
	Kept:   func(n int) string { return fmt.Sprintf("%d 条带安全信息，没有复制", n) },
	Lapsed: "没等到你答复的", LapsedSub: "没答复不算同意。还要做，就跟那个会话说一声",
	Steps: "会话自己做的", Unnamed: "没有名字的会话", StepsSub: "点开看怎么撤回",
	Title: "式神日报", Short: "日报", Done: "办完的", Open: "还没完", Decided: "你定的", Life: "生活",
	Work: "做了什么", Splits: [3]string{"项目", "人", "群"}, Rest: [3]string{"其他", "没跟人打交道的", "不在群里的"},
	ReportOf: func(name string) string { return apart(name) + "的日报" },
	Recent:   "最近做了什么", Before: "前一次", Next: "后一次", Mine: "等你的", Besides: "另外", Meetings: "录过音的会", LifeSub: "只列在这里",
	N:     func(n int) string { return fmt.Sprintf("%d 件", n) },
	Did:   func(n int) string { return fmt.Sprintf("办了 %d 件事", n) },
	Waits: func(who string) string { return "等 " + who }, WaitsYou: "等你", Going: "在做",
	By:    func(session string) string { return "会话「" + session + "」办的" },
	SentN: func(n int) string { return fmt.Sprintf("替你发了 %d 条", n) },
	Yes:   "你同意了", No: "你没同意", Said: func(x string) string { return "你说「" + x + "」" },
	Between: func(from, to string) string { return from + " 到 " + to },
	SoFar:   func(at string) string { return "今天还没过完，内容整理到 " + at }, Now: "今天",
	Making: "还在整理，先看数字", Unmade: "这天只有数字，AI 没整理成",
	Quiet: "这天没有事要汇报", QuietToday: "今天还没有事要汇报", QuietSub: "式神替你办了事，这里会写跟谁、办了什么、结果怎样",
	Since: func(day string) string { return "记录从 " + day + "开始" },
	About: "数字是从代发、值班和会话记录里数的。内容由 AI 归纳，可能有错，点开能看到出处。", Copy: "复制成文字", Copied: "已复制",
	Old: "连不上 Mac，这是手机里存着的", NotKept: "这天没存在手机里", NotKeptSub: "连上 Mac 以后就能看", Failed: "日报没读出来", Earlier: "更早", Later: "更晚", First: time.Monday,
	Finish: "标成做完", NotYet: "其实没完", NoNews: "没有下文", Finished: "标成做完了", NotFinished: "放回没完的里面了",
	EndedOn: func(day string) string { return day + "做完了" }, Answered: func(day string) string { return day + "答复了" },
	Basis: func(x string) string { return "依据：" + x }, LastHeard: func(day string) string { return day + "以后没有动静" },
	EndedBy: map[string]func(string) string{"user": fixed("你标的"), "session": func(x string) string { return "会话「" + x + "」说做完了" }, "board": fixed("「手上的事」里已划掉"),
		"chat": func(x string) string { return "「" + x + "」的聊天" }, "report": fixed("后来的日报"), "answer": fixed("你答复了")},
}

var dailyEn = Daily{
	Spans: [2]string{"Day", "Week"}, SevenDays: "7 days", ThisWeek: "This week", LastWeek: "Last week", WeekTitle: "summary", QuietWeek: "Nothing to report for these days", MakingWeek: "The summary is being put together. Until then, this is day by day",
	Stages:    map[string]string{"live": "released", "test": "in testing", "merged": "merged", "branch": "not merged"},
	StageSaid: map[string]string{"live": "released|live", "test": "test environment|in testing", "merged": "merged", "branch": "merged"}, Comma: " · ", Stop: ".",
	Commit: func(x string) string { return "Commit: " + x }, Smaller: "Smaller things", SmallerSub: "Not in the summary", OpenSub: "Noted under In hand",
	Kept:   func(n int) string { return fmt.Sprintf("Left out %d about security", n) },
	Lapsed: "Never answered", LapsedSub: "No answer was no yes. If you still want it, tell that session",
	Steps: "Done by sessions on their own", Unnamed: "Session without a name", StepsSub: "Open to see how to undo",
	Title: "Daily report", Short: "Daily", Done: "Done", Open: "Still open", Decided: "What you decided", Life: "Private life",
	Work: "What was done", Splits: [3]string{"Projects", "People", "Groups"}, Rest: [3]string{"Other", "With nobody in particular", "Not in a group"},
	ReportOf: func(name string) string { return "Report on " + name },
	Recent:   "What was done lately", Before: "The time before", Next: "The time after", Mine: "Waiting for you", Besides: "Also", Meetings: "Recorded meetings", LifeSub: "Listed only here",
	N:     func(n int) string { return several(n, "matter") },
	Did:   func(n int) string { return several(n, "matter") + " seen to" },
	Waits: func(who string) string { return "Waits for " + who }, WaitsYou: "Waits for you", Going: "Under way",
	By:    func(session string) string { return "Done by the session " + session },
	SentN: func(n int) string { return several(n, "message") + " sent for you" },
	Yes:   "You agreed", No: "You said no", Said: func(x string) string { return "You said: " + x },
	Between: func(from, to string) string { return from + " to " + to },
	SoFar:   func(at string) string { return "Today is not over; this is as of " + at }, Now: "Today",
	Making: "Still being put together, here are the numbers", Unmade: "Only numbers for this day: the AI did not manage the rest",
	Quiet: "Nothing to report for this day", QuietToday: "Nothing to report yet today", QuietSub: "Once Shikigami does something for you, this says with whom, what, and what came of it",
	Since: func(day string) string { return "On record since " + day },
	About: "The numbers are counted from what was sent, asked and worked on. The rest is an AI's summary and can be wrong; open a line to see where it is from.", Copy: "Copy as text", Copied: "Copied",
	Old: "The Mac cannot be reached. This is kept on the phone", NotKept: "This day is not on the phone", NotKeptSub: "It shows once the Mac can be reached", Failed: "The report could not be read", Earlier: "Earlier", Later: "Later", First: time.Sunday,
	Finish: "Mark as done", NotYet: "Not done after all", NoNews: "No news since", Finished: "Marked as done", NotFinished: "Open again",
	EndedOn: func(day string) string { return "Done " + day }, Answered: func(day string) string { return "Answered " + day },
	Basis: func(x string) string { return "Shown by: " + x }, LastHeard: func(day string) string { return "Nothing heard since " + day },
	EndedBy: map[string]func(string) string{"user": fixed("you marked it"), "session": func(x string) string { return "the session " + x + " says it is done" }, "board": fixed("ticked off under In hand"),
		"chat": func(x string) string { return "the chat " + x }, "report": fixed("a later report"), "answer": fixed("you answered")},
}

var dailyJa = Daily{
	Spans: [2]string{"1 日", "1 週間"}, SevenDays: "7 日間", ThisWeek: "今週", LastWeek: "先週", WeekTitle: "作業まとめ", QuietWeek: "この期間の報告はありません", MakingWeek: "まとめを作っています。それまでは日ごとの内容です",
	Stages:    map[string]string{"live": "公開済み", "test": "テスト環境に反映済み", "merged": "マージ済み", "branch": "未マージ"},
	StageSaid: map[string]string{"live": "公開|リリース", "test": "テスト環境", "merged": "マージ", "branch": "マージ"}, Comma: "、", Stop: "。",
	Commit: func(x string) string { return "コミット：" + x }, Smaller: "そのほかの小さなこと", SmallerSub: "まとめに入っていないもの", OpenSub: "「進行中の件」にあるもの",
	Kept:   func(n int) string { return fmt.Sprintf("セキュリティに関わる %d 件は除きました", n) },
	Lapsed: "返事がなかった確認", LapsedSub: "返事がないものは承認とみなしていません。必要ならそのセッションに伝えてください",
	Steps: "セッションが自分で行ったこと", Unnamed: "名前のないセッション", StepsSub: "開くと戻し方が見られます",
	Title: "式神日報", Short: "日報", Done: "終わったこと", Open: "まだ途中", Decided: "あなたが決めたこと", Life: "プライベート",
	Work: "したこと", Splits: [3]string{"プロジェクト", "人", "グループ"}, Rest: [3]string{"その他", "特定の相手なし", "グループ以外"},
	ReportOf: func(name string) string { return name + " の日報" },
	Recent:   "最近の動き", Before: "前の回", Next: "次の回", Mine: "あなた待ち", Besides: "そのほか", Meetings: "録音した会議", LifeSub: "ここだけに表示します",
	N:     func(n int) string { return fmt.Sprintf("%d 件", n) },
	Did:   func(n int) string { return fmt.Sprintf("%d 件を片付けました", n) },
	Waits: func(who string) string { return who + " の返事待ち" }, WaitsYou: "あなた待ち", Going: "進行中",
	By:    func(session string) string { return "担当セッション：" + session },
	SentN: func(n int) string { return fmt.Sprintf("代わりに %d 件送信", n) },
	Yes:   "承認しました", No: "断りました", Said: func(x string) string { return "回答「" + x + "」" },
	Between: func(from, to string) string { return from + " から " + to },
	SoFar:   func(at string) string { return "今日はまだ途中です。" + at + " 時点の内容です" }, Now: "今日",
	Making: "まとめている途中です。先に数字だけ", Unmade: "この日は数字だけです。AI がまとめられませんでした",
	Quiet: "この日の報告はありません", QuietToday: "今日の報告はまだありません", QuietSub: "式神が代わりに動くと、誰と何をして、どうなったかがここに出ます",
	Since: func(day string) string { return "記録は " + day + " から" },
	About: "数字は送信、当番、セッションの記録から数えています。内容は AI のまとめで、誤りがあるかもしれません。開くと出どころが分かります。", Copy: "テキストでコピー", Copied: "コピーしました",
	Old: "Mac につながりません。スマホに残っている分です", NotKept: "この日はスマホに残っていません", NotKeptSub: "Mac につながると見られます", Failed: "日報を読めませんでした", Earlier: "前へ", Later: "次へ", First: time.Sunday,
	Finish: "完了にする", NotYet: "まだ終わっていない", NoNews: "その後の動きなし", Finished: "完了にしました", NotFinished: "未完了に戻しました",
	EndedOn: func(day string) string { return day + " に完了" }, Answered: func(day string) string { return day + " に回答" },
	Basis: func(x string) string { return "根拠：" + x }, LastHeard: func(day string) string { return day + " 以降、動きがありません" },
	EndedBy: map[string]func(string) string{"user": fixed("あなたが完了にしました"), "session": func(x string) string { return "セッション「" + x + "」が完了と報告" }, "board": fixed("「進行中の件」で完了済み"),
		"chat": func(x string) string { return "「" + x + "」のチャット" }, "report": fixed("後日の日報"), "answer": fixed("あなたが回答しました")},
}

var dailyEs = Daily{
	Spans: [2]string{"Día", "Semana"}, SevenDays: "7 días", ThisWeek: "Esta sem.", LastWeek: "Sem. pasada", WeekTitle: "resumen", QuietWeek: "Nada que contar de estos días", MakingWeek: "Se está preparando el resumen. Mientras tanto, esto es día a día",
	Stages:    map[string]string{"live": "publicado", "test": "en pruebas", "merged": "fusionado", "branch": "sin fusionar"},
	StageSaid: map[string]string{"live": "publicad|en marcha", "test": "entorno de pruebas|en pruebas", "merged": "fusionad", "branch": "fusion"}, Comma: " · ", Stop: ".",
	Commit: func(x string) string { return "Commit: " + x }, Smaller: "Cosas menores", SmallerSub: "Fuera del resumen", OpenSub: "Anotado en «Entre manos»",
	Kept:   func(n int) string { return fmt.Sprintf("Sin copiar por seguridad: %d", n) },
	Lapsed: "Sin respuesta tuya", LapsedSub: "Sin respuesta no hay un sí. Si aún lo quieres, díselo a esa sesión",
	Steps: "Lo que hicieron las sesiones por su cuenta", Unnamed: "Sesión sin nombre", StepsSub: "Ábrelo para ver cómo deshacer",
	Title: "Informe diario", Short: "Informe", Done: "Hecho", Open: "Pendiente", Decided: "Lo que decidiste", Life: "Vida privada",
	Work: "Qué se hizo", Splits: [3]string{"Proyectos", "Personas", "Grupos"}, Rest: [3]string{"Otros", "Con nadie en particular", "Fuera de grupos"},
	ReportOf: func(name string) string { return "Informe de " + name },
	Recent:   "Qué se hizo últimamente", Before: "La vez anterior", Next: "La vez siguiente", Mine: "Te esperan", Besides: "Además", Meetings: "Reuniones grabadas", LifeSub: "Solo aparece aquí",
	N:     func(n int) string { return several(n, "asunto") },
	Did:   func(n int) string { return several(n, "asunto") + " en el día" },
	Waits: func(who string) string { return "Espera a " + who }, WaitsYou: "Te espera", Going: "En marcha",
	By:    func(session string) string { return "Lo hizo la sesión " + session },
	SentN: func(n int) string { return several(n, "mensaje") + " por ti" },
	Yes:   "Dijiste que sí", No: "Dijiste que no", Said: func(x string) string { return "Dijiste: " + x },
	Between: func(from, to string) string { return "de " + from + " a " + to },
	SoFar:   func(at string) string { return "El día no ha terminado; esto es hasta las " + at }, Now: "Hoy",
	Making: "Aún se está preparando; de momento, los números", Unmade: "Solo hay números de este día: la IA no pudo con el resto",
	Quiet: "Nada que contar de este día", QuietToday: "Hoy aún no hay nada que contar", QuietSub: "Cuando Shikigami haga algo por ti, aquí dirá con quién, qué y cómo acabó",
	Since: func(day string) string { return "Hay registro desde el " + day },
	About: "Los números salen de lo enviado, lo consultado y lo trabajado. El resto lo resume una IA y puede fallar; abre una línea para ver de dónde sale.", Copy: "Copiar como texto", Copied: "Copiado",
	Old: "No se llega al Mac. Esto es lo guardado en el teléfono", NotKept: "Este día no está en el teléfono", NotKeptSub: "Se verá cuando se llegue al Mac", Failed: "No se pudo leer el informe", Earlier: "Antes", Later: "Después", First: time.Monday,
	Finish: "Marcar como hecho", NotYet: "Aún no está hecho", NoNews: "Sin novedades", Finished: "Marcado como hecho", NotFinished: "Vuelve a estar pendiente",
	EndedOn: func(day string) string { return "Hecho el " + day }, Answered: func(day string) string { return "Respondido el " + day },
	Basis: func(x string) string { return "Según: " + x }, LastHeard: func(day string) string { return "Sin noticias desde el " + day },
	EndedBy: map[string]func(string) string{"user": fixed("lo marcaste tú"), "session": func(x string) string { return "la sesión " + x + " dice que está hecho" }, "board": fixed("tachado en «Entre manos»"),
		"chat": func(x string) string { return "el chat " + x }, "report": fixed("un informe posterior"), "answer": fixed("respondiste tú")},
}

// Clock is the time here in hours and minutes.
func Clock(t time.Time) string { return clock(t) }

// apart ends a name in Latin letters with a space, before Chinese.
func apart(name string) string {
	if r, _ := utf8.DecodeLastRuneInString(name); r < utf8.RuneSelf {
		return name + " "
	}
	return name
}

// counted leaves out what there is none of.
func counted(a string, n int, b string, m int) string {
	var out []string
	if n > 0 {
		out = append(out, fmt.Sprintf(a, n))
	}
	if m > 0 {
		out = append(out, fmt.Sprintf(b, m))
	}
	return strings.Join(out, " · ")
}

func several(n int, one string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %ss", n, one)
}
