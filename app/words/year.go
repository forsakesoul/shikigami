package words

import (
	"fmt"
	"strconv"
	"time"

	"github.com/egoist/mygo/i18n"
)

// Year is the review of a year.
type Year struct {
	Title, Cover                       func(year int) string
	Name, Lead                         string
	Counted                            func(from, to string) string
	Matters, Things, Once              string
	With                               func(n int) string
	Partner, Each                      string
	Together                           func(name string, n int) string
	Busiest, ByReport                  string
	Date                               func(month, day int) string
	ThatDay                            func(n int) string
	Latest, Dawn                       string
	Late                               func(day string) string
	Saved, Wrote, WroteHow             string
	Asked                              func(n int) string
	Sessions                           string
	LastAt, SessionsHow, Most          func(string) string
	Projects, ProjectsHow              string
	Mine, People, Messages, InSessions string
	Save, Again, Back, Next, Close     string
	NoNames, Stored, NotSaved, Failed  string
	// Covers says from when to when, and since when sessions are counted, empty for none.
	Covers func(from, to, sessions string) string
}

// DateOf is a day without its weekday.
func DateOf(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "MMMd"})
}

// Number has marks between the thousands as the language sets them.
func Number(tag string, n int) string {
	mark, from := ",", 1000
	if tag == "es" {
		mark, from = ".", 10000
	}
	s := strconv.Itoa(n)
	if n < from {
		return s
	}
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + mark + s[i:]
	}
	return s
}

var yearZh = Year{
	Covers: func(from, to, since string) string {
		if since == "" {
			return "从 " + from + "数到 " + to
		}
		return "从 " + from + "数到 " + to + "，会话从 " + since + "数起"
	},
	Title: func(y int) string { return fmt.Sprintf("%d 年终总结", y) }, Cover: func(y int) string { return fmt.Sprintf("%d，我们一起\n办了不少事", y) },
	Name: "式神年终总结", Lead: "看看这一年一起办了什么",
	Counted: func(from, to string) string { return "从 " + from + "数到 " + to + "。更早的没有记录" },
	Matters: "今年一起办的事", Things: "件事", Once: "同一件事做了几天，也只算一件。生活里的不算",
	With:    func(n int) string { return fmt.Sprintf("件，和 %d 个人", n) },
	Partner: "合作最多的人", Each: "一件事有几个人，每个人都算一次。只算工作上的人",
	Together: func(name string, n int) string { return fmt.Sprintf("你和%s一起办了 %d 件事", name, n) },
	Busiest:  "最忙的一天", ByReport: "按日报里的件数算", Date: func(m, d int) string { return fmt.Sprintf("%d.%d", m, d) },
	ThatDay: func(n int) string { return fmt.Sprintf("这天办了 %d 件", n) },
	Latest:  "最晚的一次", Dawn: "凌晨 4 点前都算前一天", Late: func(day string) string { return day + "，式神还在替你回消息" },
	Saved: "替你省下的来回", Wrote: "条消息是式神发的", WroteHow: "发出去的条数，和你答复过的请示数",
	Asked:    func(n int) string { return fmt.Sprintf("条消息是式神发的，只来问了你 %d 次", n) },
	Sessions: "和 AI 一起开的会话", LastAt: func(at string) string { return "最晚的一个忙到 " + at },
	SessionsHow: func(day string) string {
		return "从 " + day + "数起，更早的记录不在了。每个会话算在最后用到的那个月"
	},
	Most: func(name string) string { return "开得最多的是 " + name }, Projects: "一起做过的项目", ProjectsHow: "按会话个数排，和会话从同一天数起",
	Mine: "我和式神的", People: "个人", Messages: "条代发", InSessions: "个会话",
	Save: "存成图片", Again: "再看一遍", Back: "上一页", Next: "下一页", Close: "关掉",
	NoNames: "图片里没有别人的名字，也没有聊天内容", Stored: "图片存好了", NotSaved: "图片没存成", Failed: "年终总结没读出来",
}

var yearEn = Year{
	Covers: func(from, to, since string) string {
		if since == "" {
			return "Counted from " + from + " to " + to
		}
		return "Counted from " + from + " to " + to + ", sessions from " + since
	},
	Title: func(y int) string { return fmt.Sprintf("Your %d in review", y) }, Cover: func(y int) string { return fmt.Sprintf("%d, and all\nwe got done", y) },
	Name: "Shikigami's year in review", Lead: "What we got done together",
	Counted: func(from, to string) string {
		return "Counted from " + from + " to " + to + ". There is no record before that"
	},
	Matters: "Things we did this year", Things: "things done", Once: "One that took several days counts once. Private life is left out",
	With:    func(n int) string { return "things, with " + people(n) },
	Partner: "Most often with", Each: "Where several took part, each of them counts. Only people from work",
	Together: func(name string, n int) string { return "You and " + name + " got " + several(n, "thing") + " done" },
	Busiest:  "Busiest day", ByReport: "By the number of matters in the daily reports", Date: func(m, d int) string { return fmt.Sprintf("%d/%d", m, d) },
	ThatDay: func(n int) string { return several(n, "matter") + " on that day" },
	Latest:  "Latest at night", Dawn: "Until 4 in the morning it is still the day before", Late: func(day string) string { return day + ", and Shikigami was still answering for you" },
	Saved: "Back and forth you were spared", Wrote: "messages came from Shikigami", WroteHow: "Messages sent, and requests you answered",
	Asked:    func(n int) string { return "messages came from Shikigami, and you were asked " + times(n) },
	Sessions: "Sessions with an AI", LastAt: func(at string) string { return "The latest one went on until " + at },
	SessionsHow: func(day string) string {
		return "Counted from " + day + "; earlier records are gone. Each counts for the month it was last used in"
	},
	Most: func(name string) string { return "Most sessions went into " + name }, Projects: "Projects we worked on", ProjectsHow: "By number of sessions, counted from the same day",
	Mine: "Shikigami and me", People: "people", Messages: "messages sent for me", InSessions: "sessions",
	Save: "Save as picture", Again: "Once more", Back: "Back", Next: "Next", Close: "Close",
	NoNames: "The picture has nobody's name and nothing from a chat in it", Stored: "Picture saved", NotSaved: "The picture could not be saved", Failed: "The review could not be read",
}

var yearJa = Year{
	Covers: func(from, to, since string) string {
		if since == "" {
			return from + "から" + to + "まで"
		}
		return from + "から" + to + "まで" + "、セッションは" + since + "から"
	},
	Title: func(y int) string { return fmt.Sprintf("%d 年のふりかえり", y) }, Cover: func(y int) string { return fmt.Sprintf("%d 年、いっしょに\nたくさん片づけました", y) },
	Name: "式神のふりかえり", Lead: "この一年でいっしょにしたこと",
	Counted: func(from, to string) string {
		return from + "から" + to + "までの集計です。それより前の記録はありません"
	},
	Matters: "今年いっしょに片づけたこと", Things: "件の用件", Once: "数日かかった用件も 1 件と数えます。私生活は含みません",
	With:    func(n int) string { return fmt.Sprintf("件、%d 人といっしょに", n) },
	Partner: "いちばん多く組んだ人", Each: "何人かで進めた用件は、それぞれに 1 件と数えます。仕事の相手だけです",
	Together: func(name string, n int) string {
		return fmt.Sprintf("%sさんと %d 件を片づけました", name, n)
	},
	Busiest: "いちばん忙しかった日", ByReport: "日報の件数で数えています", Date: func(m, d int) string { return fmt.Sprintf("%d/%d", m, d) },
	ThatDay: func(n int) string { return fmt.Sprintf("この日は %d 件", n) },
	Latest:  "いちばん遅かった時刻", Dawn: "午前 4 時までは前の日と数えます", Late: func(day string) string { return day + "、式神はまだ返信していました" },
	Saved: "省けたやりとり", Wrote: "件のメッセージを式神が送りました", WroteHow: "送った件数と、あなたが答えた確認の数です",
	Asked:    func(n int) string { return fmt.Sprintf("件を式神が送り、確認は %d 回だけでした", n) },
	Sessions: "AI と開いたセッション", LastAt: func(at string) string { return "いちばん遅いものは " + at + " まで" },
	SessionsHow: func(day string) string {
		return day + "からの集計です。それより前の記録は残っていません。最後に使った月に数えます"
	},
	Most: func(name string) string { return "いちばん多いのは " + name }, Projects: "いっしょに進めたプロジェクト", ProjectsHow: "セッションの数の順で、同じ日からの集計です",
	Mine: "式神とわたしの", People: "人の相手", Messages: "件の代理送信", InSessions: "件のセッション",
	Save: "画像で保存", Again: "もう一度見る", Back: "前へ", Next: "次へ", Close: "閉じる",
	NoNames: "画像には、ほかの人の名前も会話の内容も入りません", Stored: "画像を保存しました", NotSaved: "画像を保存できませんでした", Failed: "ふりかえりを読み込めませんでした",
}

var yearEs = Year{
	Covers: func(from, to, since string) string {
		if since == "" {
			return "Del " + from + " al " + to
		}
		return "Del " + from + " al " + to + "; las sesiones, desde el " + since
	},
	Title: func(y int) string { return fmt.Sprintf("Tu resumen de %d", y) }, Cover: func(y int) string { return fmt.Sprintf("%d y todo lo que\nhicimos juntos", y) },
	Name: "El año con Shikigami", Lead: "Lo que hicimos juntos este año",
	Counted: func(from, to string) string {
		return "Contado del " + from + " al " + to + ". No hay registro anterior"
	},
	Matters: "Lo que hicimos este año", Things: "asuntos", Once: "Lo que llevó varios días cuenta una vez. La vida privada no entra",
	With:    func(n int) string { return "asuntos, con " + several(n, "persona") },
	Partner: "Con quien más", Each: "Si participaron varios, cuenta para cada uno. Solo gente del trabajo",
	Together: func(name string, n int) string { return "Tú y " + name + " resolvisteis " + several(n, "asunto") },
	Busiest:  "El día con más trabajo", ByReport: "Según los asuntos de los informes diarios", Date: func(m, d int) string { return fmt.Sprintf("%d/%d", d, m) },
	ThatDay: func(n int) string { return several(n, "asunto") + " ese día" },
	Latest:  "Lo más tarde", Dawn: "Hasta las 4 de la mañana cuenta como el día anterior", Late: func(day string) string { return day + ", y Shikigami seguía respondiendo por ti" },
	Saved: "Idas y vueltas que te ahorraste", Wrote: "mensajes los envió Shikigami", WroteHow: "Mensajes enviados y consultas que respondiste",
	Asked: func(n int) string {
		if n == 1 {
			return "mensajes los envió Shikigami, y te consultó 1 vez"
		}
		return fmt.Sprintf("mensajes los envió Shikigami, y te consultó %d veces", n)
	},
	Sessions: "Sesiones con una IA", LastAt: func(at string) string { return "La más tardía duró hasta las " + at },
	SessionsHow: func(day string) string {
		return "Contado desde el " + day + "; lo anterior ya no está. Cada una cuenta en el mes en que se usó por última vez"
	},
	Most: func(name string) string { return "La mayoría fueron para " + name }, Projects: "Proyectos en los que trabajamos", ProjectsHow: "Por número de sesiones, contadas desde el mismo día",
	Mine: "Shikigami y yo", People: "personas", Messages: "mensajes enviados por mí", InSessions: "sesiones",
	Save: "Guardar imagen", Again: "Ver otra vez", Back: "Atrás", Next: "Siguiente", Close: "Cerrar",
	NoNames: "La imagen no lleva nombres de nadie ni nada de los chats", Stored: "Imagen guardada", NotSaved: "No se pudo guardar la imagen", Failed: "No se pudo leer el resumen",
}

func people(n int) string {
	if n == 1 {
		return "1 person"
	}
	return fmt.Sprintf("%d people", n)
}

func times(n int) string {
	if n == 1 {
		return "once"
	}
	return fmt.Sprintf("%d times", n)
}
