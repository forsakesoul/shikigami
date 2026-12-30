package words

import (
	"fmt"
	"time"

	"github.com/egoist/mygo/i18n"
)

// Daily is the daily report.
type Daily struct {
	Title, Short                     string
	Done, Open, Decided, Own, Life   string
	Matters, People, Sent, Settled   string // under a number
	N, Did, SentN, Hour              func(n int) string
	HourN                            func(h, n int) string
	Waits, By, Said, SoFar, Since    func(string) string
	WaitsYou, Going, Yes, No, Now    string
	Between                          func(from, to string) string
	Making, Unmade                   string
	Quiet, QuietToday, QuietSub      string
	About, Copy, Copied              string
	Old, NotKept, NotKeptSub, Failed string
	Earlier, Later                   string
	// What sessions did without asking.
	Steps, Unnamed string
	StepsN         func(int) string
	// What became of it since: when it ended, and what shows it.
	Finish, NotYet, NoNews, Finished, NotFinished, Closed string
	EndedOn, Answered, Basis, LastHeard                   func(string) string
	EndedBy                                               map[string]func(from string) string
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
func MonthOf(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "yMMMM"})
}
func WeekdayOf(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "EEEEE"})
}

var dailyZh = Daily{
	Steps: "会话自己做的", Unnamed: "没有名字的会话", StepsN: func(n int) string { return fmt.Sprintf("%d 件，点开看怎么撤回", n) },
	Title: "式神日报", Short: "日报", Done: "办完的", Open: "还没完", Decided: "你定的", Own: "你自己的项目", Life: "生活",
	Matters: "件事", People: "个人", Sent: "条代发", Settled: "件你定的",
	N:     func(n int) string { return fmt.Sprintf("%d 件", n) },
	Did:   func(n int) string { return fmt.Sprintf("办了 %d 件事", n) },
	Waits: func(who string) string { return "等 " + who }, WaitsYou: "等你", Going: "在做",
	By:    func(session string) string { return "会话「" + session + "」办的" },
	SentN: func(n int) string { return fmt.Sprintf("替你发了 %d 条", n) },
	Yes:   "你同意了", No: "你没同意", Said: func(x string) string { return "你说「" + x + "」" },
	Between: func(from, to string) string { return from + " 到 " + to }, Hour: func(h int) string { return fmt.Sprintf("%d 点", h) },
	HourN: func(h, n int) string { return fmt.Sprintf("%d 点，%d 条", h, n) },
	SoFar: func(at string) string { return "今天还没过完，内容整理到 " + at }, Now: "今天",
	Making: "还在整理，先看数字", Unmade: "这天只有数字，AI 没整理成",
	Quiet: "这天没有事要汇报", QuietToday: "今天还没有事要汇报", QuietSub: "式神替你办了事，这里会写跟谁、办了什么、结果怎样",
	Since: func(day string) string { return "记录从 " + day + "开始" },
	About: "数字是从代发、值班和会话记录里数的。内容由 AI 归纳，可能有错，点开能看到出处。", Copy: "复制成文字", Copied: "已复制",
	Old: "连不上 Mac，这是手机里存着的", NotKept: "这天没存在手机里", NotKeptSub: "连上 Mac 以后就能看", Failed: "日报没读出来", Earlier: "上个月", Later: "下个月", First: time.Monday,
	Finish: "标成做完", Closed: "后来了结的", NotYet: "其实没完", NoNews: "没有下文", Finished: "标成做完了", NotFinished: "放回没完的里面了",
	EndedOn: func(day string) string { return day + "做完了" }, Answered: func(day string) string { return day + "答复了" },
	Basis: func(x string) string { return "依据：" + x }, LastHeard: func(day string) string { return day + "以后没有动静" },
	EndedBy: map[string]func(string) string{"user": fixed("你标的"), "session": func(x string) string { return "会话「" + x + "」说做完了" }, "board": fixed("「手上的事」里已划掉"),
		"chat": func(x string) string { return "「" + x + "」的聊天" }, "report": fixed("后来的日报"), "answer": fixed("你答复了")},
}

var dailyEn = Daily{
	Steps: "Done by sessions on their own", Unnamed: "Session without a name", StepsN: func(n int) string { return several(n, "thing") + ", open to see how to undo" },
	Title: "Daily report", Short: "Daily", Done: "Done", Open: "Still open", Decided: "What you decided", Own: "Your own projects", Life: "Private life",
	Matters: "matters", People: "people", Sent: "sent for you", Settled: "decided by you",
	N:     func(n int) string { return several(n, "matter") },
	Did:   func(n int) string { return several(n, "matter") + " seen to" },
	Waits: func(who string) string { return "Waits for " + who }, WaitsYou: "Waits for you", Going: "Under way",
	By:    func(session string) string { return "Done by the session " + session },
	SentN: func(n int) string { return several(n, "message") + " sent for you" },
	Yes:   "You agreed", No: "You said no", Said: func(x string) string { return "You said: " + x },
	Between: func(from, to string) string { return from + " to " + to }, Hour: func(h int) string { return fmt.Sprintf("%d:00", h) },
	HourN: func(h, n int) string { return fmt.Sprintf("%d:00, %d sent", h, n) },
	SoFar: func(at string) string { return "Today is not over; this is as of " + at }, Now: "Today",
	Making: "Still being put together, here are the numbers", Unmade: "Only numbers for this day: the AI did not manage the rest",
	Quiet: "Nothing to report for this day", QuietToday: "Nothing to report yet today", QuietSub: "Once Shikigami does something for you, this says with whom, what, and what came of it",
	Since: func(day string) string { return "On record since " + day },
	About: "The numbers are counted from what was sent, asked and worked on. The rest is an AI's summary and can be wrong; open a line to see where it is from.", Copy: "Copy as text", Copied: "Copied",
	Old: "The Mac cannot be reached. This is kept on the phone", NotKept: "This day is not on the phone", NotKeptSub: "It shows once the Mac can be reached", Failed: "The report could not be read", Earlier: "Previous month", Later: "Next month", First: time.Sunday,
	Finish: "Mark as done", Closed: "Settled since", NotYet: "Not done after all", NoNews: "No news since", Finished: "Marked as done", NotFinished: "Open again",
	EndedOn: func(day string) string { return "Done " + day }, Answered: func(day string) string { return "Answered " + day },
	Basis: func(x string) string { return "Shown by: " + x }, LastHeard: func(day string) string { return "Nothing heard since " + day },
	EndedBy: map[string]func(string) string{"user": fixed("you marked it"), "session": func(x string) string { return "the session " + x + " says it is done" }, "board": fixed("ticked off under In hand"),
		"chat": func(x string) string { return "the chat " + x }, "report": fixed("a later report"), "answer": fixed("you answered")},
}

var dailyJa = Daily{
	Steps: "セッションが自分で行ったこと", Unnamed: "名前のないセッション", StepsN: func(n int) string { return fmt.Sprintf("%d 件、開くと戻し方が見られます", n) },
	Title: "式神日報", Short: "日報", Done: "終わったこと", Open: "まだ途中", Decided: "あなたが決めたこと", Own: "自分のプロジェクト", Life: "プライベート",
	Matters: "用件", People: "相手", Sent: "代わりに送信", Settled: "あなたの判断",
	N:     func(n int) string { return fmt.Sprintf("%d 件", n) },
	Did:   func(n int) string { return fmt.Sprintf("%d 件を片付けました", n) },
	Waits: func(who string) string { return who + " の返事待ち" }, WaitsYou: "あなた待ち", Going: "進行中",
	By:    func(session string) string { return "担当セッション：" + session },
	SentN: func(n int) string { return fmt.Sprintf("代わりに %d 件送信", n) },
	Yes:   "承認しました", No: "断りました", Said: func(x string) string { return "回答「" + x + "」" },
	Between: func(from, to string) string { return from + " から " + to }, Hour: func(h int) string { return fmt.Sprintf("%d 時", h) },
	HourN: func(h, n int) string { return fmt.Sprintf("%d 時に %d 件", h, n) },
	SoFar: func(at string) string { return "今日はまだ途中です。" + at + " 時点の内容です" }, Now: "今日",
	Making: "まとめている途中です。先に数字だけ", Unmade: "この日は数字だけです。AI がまとめられませんでした",
	Quiet: "この日の報告はありません", QuietToday: "今日の報告はまだありません", QuietSub: "式神が代わりに動くと、誰と何をして、どうなったかがここに出ます",
	Since: func(day string) string { return "記録は " + day + " から" },
	About: "数字は送信、当番、セッションの記録から数えています。内容は AI のまとめで、誤りがあるかもしれません。開くと出どころが分かります。", Copy: "テキストでコピー", Copied: "コピーしました",
	Old: "Mac につながりません。スマホに残っている分です", NotKept: "この日はスマホに残っていません", NotKeptSub: "Mac につながると見られます", Failed: "日報を読めませんでした", Earlier: "前の月", Later: "次の月", First: time.Sunday,
	Finish: "完了にする", Closed: "その後に片付いたこと", NotYet: "まだ終わっていない", NoNews: "その後の動きなし", Finished: "完了にしました", NotFinished: "未完了に戻しました",
	EndedOn: func(day string) string { return day + " に完了" }, Answered: func(day string) string { return day + " に回答" },
	Basis: func(x string) string { return "根拠：" + x }, LastHeard: func(day string) string { return day + " 以降、動きがありません" },
	EndedBy: map[string]func(string) string{"user": fixed("あなたが完了にしました"), "session": func(x string) string { return "セッション「" + x + "」が完了と報告" }, "board": fixed("「進行中の件」で完了済み"),
		"chat": func(x string) string { return "「" + x + "」のチャット" }, "report": fixed("後日の日報"), "answer": fixed("あなたが回答しました")},
}

var dailyEs = Daily{
	Steps: "Lo que hicieron las sesiones por su cuenta", Unnamed: "Sesión sin nombre", StepsN: func(n int) string { return several(n, "cosa") + ", ábrelo para ver cómo deshacer" },
	Title: "Informe diario", Short: "Informe", Done: "Hecho", Open: "Pendiente", Decided: "Lo que decidiste", Own: "Tus proyectos", Life: "Vida privada",
	Matters: "asuntos", People: "personas", Sent: "enviados por ti", Settled: "decididos por ti",
	N:     func(n int) string { return several(n, "asunto") },
	Did:   func(n int) string { return several(n, "asunto") + " en el día" },
	Waits: func(who string) string { return "Espera a " + who }, WaitsYou: "Te espera", Going: "En marcha",
	By:    func(session string) string { return "Lo hizo la sesión " + session },
	SentN: func(n int) string { return several(n, "mensaje") + " por ti" },
	Yes:   "Dijiste que sí", No: "Dijiste que no", Said: func(x string) string { return "Dijiste: " + x },
	Between: func(from, to string) string { return "de " + from + " a " + to }, Hour: func(h int) string { return fmt.Sprintf("%d:00", h) },
	HourN: func(h, n int) string { return fmt.Sprintf("%d:00, %d enviados", h, n) },
	SoFar: func(at string) string { return "El día no ha terminado; esto es hasta las " + at }, Now: "Hoy",
	Making: "Aún se está preparando; de momento, los números", Unmade: "Solo hay números de este día: la IA no pudo con el resto",
	Quiet: "Nada que contar de este día", QuietToday: "Hoy aún no hay nada que contar", QuietSub: "Cuando Shikigami haga algo por ti, aquí dirá con quién, qué y cómo acabó",
	Since: func(day string) string { return "Hay registro desde el " + day },
	About: "Los números salen de lo enviado, lo consultado y lo trabajado. El resto lo resume una IA y puede fallar; abre una línea para ver de dónde sale.", Copy: "Copiar como texto", Copied: "Copiado",
	Old: "No se llega al Mac. Esto es lo guardado en el teléfono", NotKept: "Este día no está en el teléfono", NotKeptSub: "Se verá cuando se llegue al Mac", Failed: "No se pudo leer el informe", Earlier: "Mes anterior", Later: "Mes siguiente", First: time.Monday,
	Finish: "Marcar como hecho", Closed: "Resuelto después", NotYet: "Aún no está hecho", NoNews: "Sin novedades", Finished: "Marcado como hecho", NotFinished: "Vuelve a estar pendiente",
	EndedOn: func(day string) string { return "Hecho el " + day }, Answered: func(day string) string { return "Respondido el " + day },
	Basis: func(x string) string { return "Según: " + x }, LastHeard: func(day string) string { return "Sin noticias desde el " + day },
	EndedBy: map[string]func(string) string{"user": fixed("lo marcaste tú"), "session": func(x string) string { return "la sesión " + x + " dice que está hecho" }, "board": fixed("tachado en «Entre manos»"),
		"chat": func(x string) string { return "el chat " + x }, "report": fixed("un informe posterior"), "answer": fixed("respondiste tú")},
}

// Clock is the time here in hours and minutes.
func Clock(t time.Time) string { return clock(t) }

func several(n int, one string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %ss", n, one)
}
