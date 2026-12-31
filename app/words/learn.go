package words

import (
	"fmt"
	"strings"
)

// Learn is how the people the user knows are sorted out from the chats: what
// it is good for, how far it is in each app, and what is asked about.
type Learn struct {
	// Held: it is paused with the rest, or only where on-call itself is.
	Held func(all bool) string
	// Nothing: looked, and there was hardly anything new.
	Nothing func(ago string) string
	// Lead says what it is good for, LeadSub where it stays.
	Lead, LeadSub string
	// States are the four there are: read, wait, done and off.
	States map[string]string
	// Begun: how many chats there are is not known yet.
	Begun           string
	Chats, People   func(done, total int) string
	Left            func(minutes int) string
	Next, Total     func(when string) string // when it goes on, and when it was done
	Soon            string                   // it goes on, nobody knows when
	Never, Closed   string
	Known           func(n int, when string) string
	Named           func(n int) string // so many people were picked one by one
	Who             string
	Doubts          func(n int) string
	Boss            func(name, boss string) string
	Twice, Split    string // why it is asked: read only twice, or read two ways
	Unclear         string
	InUse           func(n int) string
	InUseSub, See   string
	One, OneSub     string
	Pick, Shut      string
	Clear, ClearSub string
	Choose          string
	ClearOf         func(app string) string
	// Waits is why it stands still, by desk.Reading.Why; {App} is the app.
	Waits map[string]string
	// Everyone leads back from those with a guess.
	Everyone string
}

// Wait names the app in one of Waits.
func (x Learn) Wait(why, app string) string { return strings.ReplaceAll(x.Waits[why], "{App}", app) }

func held(all, some string) func(bool) string {
	return func(every bool) string {
		if every {
			return all
		}
		return some
	}
}

// many is a sentence for one and one for several.
func many(one, more string) func(int) string {
	return func(n int) string {
		if n == 1 {
			return one
		}
		return fmt.Sprintf(more, n)
	}
}

// hours has minutes said in hours from an hour and a half on.
func hours(minutes, more string) func(int) string {
	return func(n int) string {
		if n < 90 {
			return fmt.Sprintf(minutes, n)
		}
		return fmt.Sprintf(more, (n+30)/60)
	}
}

var learnZh = Learn{
	Held:    held("已全部暂停，梳理也停着", "值班暂停着，梳理也停着"),
	Nothing: func(ago string) string { return ago + "看过，没什么新的" },
	Lead:    "式神读你的聊天，记住谁是谁、管什么、你怎么称呼对方，替你回消息时用。", LeadSub: "记下的只存在这台 Mac 上。读的时候会用到你选的 AI。",
	States: map[string]string{"read": "正在读", "wait": "在等", "done": "读完了", "off": "停着"},
	Begun:  "刚开始，先看看有多少个聊天",
	Chats:  func(done, total int) string { return fmt.Sprintf("已读 %d 个，共 %d 个聊天", done, total) },
	People: func(done, total int) string { return fmt.Sprintf("已读 %d 个人，共 %d 个", done, total) },
	Left:   hours("大约还要 %d 分钟", "大约还要 %d 小时"),
	Next:   func(when string) string { return when + " 接着读" }, Soon: "好了就接着读",
	Total: func(when string) string { return when + " 更新" },
	Never: "还没打开过。打开就开始读，关掉再开会接着上次的进度", Closed: "你关掉的，记下的还在。打开就接着读",
	Known: func(n int, when string) string {
		if when == "" {
			return fmt.Sprintf("认识 %d 个人。有新消息会接着记", n)
		}
		return fmt.Sprintf("认识 %d 个人，%s 更新过。有新消息会接着记", n, when)
	},
	Named:  func(n int) string { return fmt.Sprintf("现在只读你选的 %d 个人", n) },
	Who:    "看看是谁",
	Doubts: func(n int) string { return fmt.Sprintf("有 %d 件事拿不准", n) },
	Boss:   func(name, boss string) string { return name + "的上级是" + boss + "吗？" },
	Twice:  "只读到过两次，会影响找谁拍板，所以问你", Split: "读到过不同的说法，会影响找谁拍板，所以问你", Unclear: "不清楚",
	InUse:    func(n int) string { return fmt.Sprintf("%d 条推测已经在用", n) },
	InUseSub: "名片上带虚线的就是，看到不对的随时改", See: "看看",
	One: "只梳理某一个人", OneSub: "打开上面的开关后不用点，聊得多的人会自己读到", Pick: "选人", Shut: "收起",
	Clear: "清掉梳理出来的", ClearSub: "可以只清一个软件，你自己写的会留着。全部忘掉会连你写的一起删", Choose: "清掉…", ClearOf: named("从%s读到的"),
	Waits:    map[string]string{"busy": "这台 Mac 正忙", "records": "先翻一遍这台 Mac 上的会话记录，可能要半小时", "unread": "现在读不到{App}", "account": "{App}换了账号，换回来才接着读", "today": "今天的读取次数用完了"},
	Everyone: "看所有人",
}

var learnEn = Learn{
	Held:    held("Everything is paused, and reading too", "On-call is paused, and reading too"),
	Nothing: func(ago string) string { return "Looked " + ago + ", hardly anything new" },
	Lead:    "Shikigami reads your chats to remember who is who, what they do and what you call them, and uses that when it answers for you.", LeadSub: "What it notes stays on this Mac. Reading uses the AI you chose.",
	States: map[string]string{"read": "Reading", "wait": "Waiting", "done": "Up to date", "off": "Stopped"},
	Begun:  "Just started, looking how many chats there are",
	Chats:  func(done, total int) string { return fmt.Sprintf("%d of %d chats read", done, total) },
	People: func(done, total int) string { return fmt.Sprintf("Read about %d of %d people", done, total) },
	Left:   hours("about %d min left", "about %d hours left"),
	Next:   func(when string) string { return "goes on " + when }, Soon: "goes on once that is over",
	Total: func(when string) string { return "updated " + when },
	Never: "Never switched on. It starts reading once you do, and goes on where it stopped if you switch it off and on again", Closed: "You switched it off. What was noted is kept, and it goes on where it stopped",
	Known: func(n int, when string) string {
		who := "Knows " + fmt.Sprint(n) + " people"
		if n == 1 {
			who = "Knows 1 person"
		}
		if when != "" {
			who += ", updated " + when
		}
		return who + ". New messages are read as they come"
	},
	Named:  many("Only the person you picked is read now", "Only the %d people you picked are read now"),
	Who:    "See who",
	Doubts: many("1 thing is unclear", "%d things are unclear"),
	Boss:   func(name, boss string) string { return "Does " + name + " report to " + boss + "?" },
	Twice:  "It was read only twice, and decides who is asked for a yes", Split: "It was read two ways, and decides who is asked for a yes", Unclear: "Not sure",
	InUse:    many("1 guess is in use", "%d guesses are in use"),
	InUseSub: "They have a dotted underline on the cards. Change what is wrong at any time", See: "Show",
	One: "Read about one person only", OneSub: "Not needed with a switch above on: those you talk with most are read anyway", Pick: "Pick", Shut: "Close",
	Clear: "Clear what was found", ClearSub: "Clear one app, and what you wrote yourself stays. Forgetting everything deletes that too", Choose: "Clear…", ClearOf: named("What was read in %s"),
	Waits:    map[string]string{"busy": "This Mac is busy", "records": "First it goes through the sessions on this Mac, which can take half an hour", "unread": "{App} cannot be read now", "account": "{App} has another account now. It goes on with the first one", "today": "Today's questions are used up"},
	Everyone: "Show everyone",
}

var learnJa = Learn{
	Held: held("すべて一時停止中です。読み取りも止まっています", "当番は一時停止中です。読み取りも止まっています"),
	Nothing: func(ago string) string {
		return "前回：" + ago + "。新しい内容はほとんどありません"
	},
	Lead: "式神がチャットを読み、誰が誰で、何の担当か、どう呼んでいるかを覚えて、代わりに返信するときに使います。", LeadSub: "記録はこの Mac にだけ残ります。読むときは選んだ AI を使います。",
	States: map[string]string{"read": "読み取り中", "wait": "待機中", "done": "完了", "off": "停止中"},
	Begun:  "始めたばかりです。チャットの数を調べています",
	Chats: func(done, total int) string {
		return fmt.Sprintf("チャット %d / %d 件を読みました", done, total)
	},
	People: func(done, total int) string { return fmt.Sprintf("%d / %d 人分を読みました", done, total) },
	Left:   hours("残り約 %d 分", "残り約 %d 時間"),
	Next:   func(when string) string { return when + " に再開" }, Soon: "終わりしだい再開",
	Total: func(when string) string { return when + " に更新" },
	Never: "まだオンにしていません。オンにすると読み始め、切ってもまた続きから読みます", Closed: "オフにしています。記録は残っていて、オンにすると続きから読みます",
	Known: func(n int, when string) string {
		if when == "" {
			return fmt.Sprintf("%d 人を覚えています。新しいメッセージも読みます", n)
		}
		return fmt.Sprintf("%d 人を覚えています。%s に更新。新しいメッセージも読みます", n, when)
	},
	Named:  func(n int) string { return fmt.Sprintf("今は選んだ %d 人だけを読んでいます", n) },
	Who:    "誰かを見る",
	Doubts: func(n int) string { return fmt.Sprintf("はっきりしないことが %d 件", n) },
	Boss:   func(name, boss string) string { return name + "さんの上司は" + boss + "さんですか？" },
	Twice:  "2 回しか読み取れていません。誰に判断を仰ぐかに関わるので確認します", Split: "違う内容が読み取れました。誰に判断を仰ぐかに関わるので確認します", Unclear: "わからない",
	InUse:    func(n int) string { return fmt.Sprintf("推測 %d 件を使っています", n) },
	InUseSub: "カードでは点線が付いています。違っていればいつでも直せます", See: "見る",
	One: "1 人だけ読む", OneSub: "上のスイッチがオンなら不要です。よく話す人は自動で読みます", Pick: "選ぶ", Shut: "閉じる",
	Clear: "読み取った内容を消す", ClearSub: "アプリごとに消せば、自分で書いた内容は残ります。すべて忘れると、それも消えます", Choose: "消す…", ClearOf: named("%s から読み取った内容"),
	Waits:    map[string]string{"busy": "この Mac が混み合っています", "records": "先にこの Mac のセッション記録を調べます。30 分ほどかかることがあります", "unread": "今は {App} を読めません", "account": "{App} が別のアカウントです。元に戻すと続けます", "today": "今日の回数を使い切りました"},
	Everyone: "全員を表示",
}

var learnEs = Learn{
	Held: held("Todo está en pausa, y la lectura también", "La guardia está en pausa, y la lectura también"),
	Nothing: func(ago string) string {
		return "Última lectura " + ago + ", casi nada nuevo"
	},
	Lead: "Shikigami lee tus chats para recordar quién es quién, qué lleva y cómo le llamas, y lo usa cuando responde por ti.", LeadSub: "Lo anotado se queda en este Mac. Para leer usa la IA que elegiste.",
	States: map[string]string{"read": "Leyendo", "wait": "En espera", "done": "Al día", "off": "Parado"},
	Begun:  "Acaba de empezar y mira cuántos chats hay",
	Chats:  func(done, total int) string { return fmt.Sprintf("%d de %d chats leídos", done, total) },
	People: func(done, total int) string { return fmt.Sprintf("Leído sobre %d de %d personas", done, total) },
	Left:   hours("quedan unos %d min", "quedan unas %d horas"),
	Next:   func(when string) string { return "sigue: " + when }, Soon: "sigue en cuanto se pueda",
	Total: func(when string) string { return "actualizado: " + when },
	Never: "Aún sin activar. Al activarlo empieza a leer, y si lo apagas y lo enciendes sigue donde estaba", Closed: "Lo apagaste. Lo anotado se conserva y seguirá donde estaba",
	Known: func(n int, when string) string {
		who := "Conoce a " + fmt.Sprint(n) + " personas"
		if n == 1 {
			who = "Conoce a 1 persona"
		}
		if when != "" {
			who += ", actualizado: " + when
		}
		return who + ". Sigue con los mensajes nuevos"
	},
	Named:  many("Ahora solo se lee a la persona que elegiste", "Ahora solo se lee a las %d personas que elegiste"),
	Who:    "Ver a quién",
	Doubts: many("1 cosa no está clara", "%d cosas no están claras"),
	Boss:   func(name, boss string) string { return "¿" + name + " depende de " + boss + "?" },
	Twice:  "Solo se leyó dos veces, y decide a quién se pide el visto bueno", Split: "Se leyó de dos formas, y decide a quién se pide el visto bueno", Unclear: "No lo sé",
	InUse:    many("1 suposición en uso", "%d suposiciones en uso"),
	InUseSub: "Llevan un subrayado de puntos en las tarjetas. Corrígelas cuando quieras", See: "Ver",
	One: "Leer sobre una sola persona", OneSub: "No hace falta con un interruptor de arriba activado: se lee a quienes más tratas", Pick: "Elegir", Shut: "Cerrar",
	Clear: "Borrar lo encontrado", ClearSub: "Si borras solo una app, lo que escribiste tú se queda. Olvidarlo todo lo borra también", Choose: "Borrar…", ClearOf: named("Lo leído en %s"),
	Waits:    map[string]string{"busy": "Este Mac está ocupado", "records": "Primero revisa las sesiones de este Mac; puede tardar media hora", "unread": "Ahora no se puede leer {App}", "account": "{App} tiene otra cuenta. Sigue cuando vuelva la primera", "today": "Se acabaron las preguntas de hoy"},
	Everyone: "Ver a todos",
}
