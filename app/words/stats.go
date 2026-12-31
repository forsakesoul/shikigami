package words

import "time"

// Stats is what the app says of the anonymous count. site/privacy.ts and
// src/stats.ts say the same: change them together.
type Stats struct {
	// Items is everything that is reported, a line each. The last NewItems are
	// what the newest explanation adds: whoever took part before is asked for
	// those alone, in the words that begin with New. NewStop is what no ends.
	Title, Why, Lead                             string
	Items                                        []string
	Never, Rules, Free                           string
	NewTitle, NewWhy, NewStop, NewLead, NewRules string
	// Short and Open are of the card that stays after the window was closed.
	Short, Open, Change    string
	No, Yes, Look, Hide    string
	Setting, On, Off, Asks string
	Waits                  func(t time.Time) string
	Banned, ByAdmin        string
	// Reason is why it is banned, by who did it.
	Reason func(by, path string) string
	What   string
	Next   func(t time.Time) string
	Like   string
	// Kept is how it stands for them until they answer.
	Kept string
}

// NewItems is how many the newest explanation added.
const NewItems = 4

var statsZh = Stats{
	Title:   "要不要参加匿名统计？",
	Why:     "我们想知道有多少台电脑在用式神，用得顺不顺。",
	Lead:    "参加的话，每天最多报一次下面这些，只用来统计。",
	NewLead: "想多报的是这四项，同样只用来统计。", NewStop: "不参加的话，原来那些也会停。",
	Items: []string{
		"式神和 App 的版本",
		"系统和芯片",
		"界面语言",
		"连了哪几种聊天软件",
		"值班开没开",
		"哪一周装的，是不是本周、本月第一次报",
		"设置走到了哪一步：装好、连上聊天软件、开了值班",
		"前一天有没有发过消息，有没有写过草稿",
		"前一天出过哪类故障：登录过期、读不到、发不出、AI 用不了、更新失败",
		"用的是 Claude、Codex，还是都用",
	},
	Never:    "不收聊天内容、名字、账号、文件和报错原文。服务器用网络地址认出是哪个国家，地址不存。",
	Rules:    "24 小时以后才报第一次。",
	Free:     "不参加也什么都能用，以后不再问。",
	NewTitle: "匿名统计想多报四项，可以吗？",
	NewWhy:   "你已经在参加每天一次的匿名统计，这个版本想多报四项。",
	NewRules: "参加的话，24 小时以后才报新的四项。没选之前只报原来那些。",
	Short:    "每天最多报一次，只用来统计，不收聊天内容、名字和账号。不参加也什么都能用。", Open: "看看报什么", Change: "以后想改，在设置里。",
	No: "不参加", Yes: "参加", Look: "看看要发的原文", Hide: "收起原文",
	Setting: "匿名统计", On: "每天最多报一次，不含账号和聊天内容", Off: "已关掉，什么都不发", Asks: "你还没有选，什么都没发",
	Waits:  func(t time.Time) string { return since("zh-Hans", t) + " 以后报第一次" },
	Banned: "已禁止", ByAdmin: "已由管理员禁止",
	Reason: func(by, path string) string {
		if by == "environment" {
			return "环境变量 DO_NOT_TRACK 或 SHIKIGAMI_NO_STATS"
		}
		return "因为有这个文件：" + path
	},
	What: "看看报了什么", Next: func(t time.Time) string {
		return since("zh-Hans", t) + " 以后会发出这一份，前一天的情况以那时为准"
	}, Like: "参加以后，会发出这样一份",
	Kept: "新加了几项，等你同意才报。现在只报原来那些",
}

var statsEn = Stats{
	Title:   "Take part in an anonymous count?",
	Why:     "We would like to know how many computers use Shikigami and whether it works well there.",
	Lead:    "If you take part, this is reported once a day at most, and used for statistics only.",
	NewLead: "These are the four, also for statistics only.", NewStop: "If you do not take part, the earlier ones stop too.",
	Items: []string{
		"The versions of Shikigami and its app",
		"System and chip",
		"Language",
		"Which kinds of chat app are connected",
		"Whether on-call is on",
		"The week it was installed in, and whether this is the first report this week and this month",
		"How far the setup got: installed, a chat app connected, on-call switched on",
		"Whether anything was sent and whether anything was drafted in the last day",
		"Which kinds of fault there were in the last day: login expired, cannot read, cannot send, AI not available, update failed",
		"Whether it uses Claude, Codex or both",
	},
	Never:    "Nothing from your chats, no names, accounts or files, and not what an error said. The server tells the country from the network address and does not store the address.",
	Rules:    "The first report goes out after 24 hours.",
	Free:     "Everything works without it too, and you will not be asked again.",
	NewTitle: "May the anonymous count report four more things?",
	NewWhy:   "You already take part in the anonymous count, once a day. This version would like to report four more things.",
	NewRules: "If you take part, the new ones are reported after 24 hours. Until you choose, only the earlier ones are.",
	Short:    "Once a day at most, for statistics only, nothing from your chats, no names or accounts. Everything works without it too.", Open: "See what is sent", Change: "You can change it in Settings.",
	No: "Don’t take part", Yes: "Take part", Look: "See the very text", Hide: "Hide the text",
	Setting: "Anonymous count", On: "Once a day at most, without accounts or anything from your chats", Off: "Off. Nothing is sent", Asks: "You have not chosen yet. Nothing has been sent",
	Waits:  func(t time.Time) string { return "The first report goes out after " + since("en", t) },
	Banned: "Blocked", ByAdmin: "Blocked by your administrator",
	Reason: func(by, path string) string {
		if by == "environment" {
			return "The variable DO_NOT_TRACK or SHIKIGAMI_NO_STATS"
		}
		return "Because of this file: " + path
	},
	What: "See what is sent", Next: func(t time.Time) string {
		return "This goes out after " + since("en", t) + ", with the last day as of then"
	}, Like: "If you take part, a report like this goes out",
	Kept: "There is something new that waits for your word. Until then it reports what it did before",
}

var statsJa = Stats{
	Title:   "匿名の集計に参加しますか？",
	Why:     "式神が何台のパソコンで使われ、問題なく動いているかを知るためのものです。",
	Lead:    "参加すると、次の内容を 1 日 1 回まで送ります。集計にだけ使います。",
	NewLead: "加えるのは次の 4 項目です。これも集計にだけ使います。", NewStop: "参加しない場合は、これまでの項目も送りません。",
	Items: []string{
		"式神とアプリのバージョン",
		"OS とチップ",
		"表示言語",
		"接続しているチャットアプリの種類",
		"当番がオンかどうか",
		"インストールした週と、今週・今月で最初の送信かどうか",
		"設定がどこまで進んだか：インストール、チャットアプリの接続、当番オン",
		"直近 1 日に送信したかどうか、下書きを作ったかどうか",
		"直近 1 日に起きた不具合の種類：ログイン切れ、読み取れない、送信できない、AI が使えない、更新の失敗",
		"Claude と Codex のどちらを使っているか、または両方か",
	},
	Never:    "チャットの内容、名前、アカウント、ファイル、エラーの文面は集めません。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。",
	Rules:    "最初に送るのは 24 時間たってからです。",
	Free:     "参加しなくてもすべて使えます。今後は確認しません。",
	NewTitle: "匿名の集計に 4 項目を加えてもよいですか？",
	NewWhy:   "1 日 1 回の匿名の集計に参加中です。このバージョンでは 4 項目を加えます。",
	NewRules: "参加した場合、新しい項目を送るのは 24 時間たってからです。選ぶまでは、これまでの項目だけを送ります。",
	Short:    "1 日 1 回まで、集計にだけ使います。チャットの内容、名前、アカウントは集めません。参加しなくてもすべて使えます。", Open: "送る内容を見る", Change: "あとから設定で変更できます。",
	No: "参加しない", Yes: "参加する", Look: "送る内容の原文を見る", Hide: "原文を閉じる",
	Setting: "匿名の集計", On: "1 日 1 回まで。アカウントやチャットの内容は含みません", Off: "オフです。何も送りません", Asks: "まだ選んでいません。何も送っていません",
	Waits:  func(t time.Time) string { return "最初に送るのは " + since("ja", t) + " 以降です" },
	Banned: "禁止されています", ByAdmin: "管理者が禁止しています",
	Reason: func(by, path string) string {
		if by == "environment" {
			return "環境変数 DO_NOT_TRACK または SHIKIGAMI_NO_STATS"
		}
		return "このファイルがあるため：" + path
	},
	What: "送る内容を見る", Next: func(t time.Time) string {
		return since("ja", t) + " 以降にこの内容を送ります。直近 1 日の状況は、その時点のものになります"
	}, Like: "参加すると、このような内容を送ります",
	Kept: "新しい項目があります。同意するまでは、これまでの項目だけを送ります",
}

var statsEs = Stats{
	Title:   "¿Quieres participar en un recuento anónimo?",
	Why:     "Queremos saber en cuántos ordenadores se usa Shikigami y si funciona bien.",
	Lead:    "Si participas, se envía esto como mucho una vez al día, solo para estadísticas.",
	NewLead: "Son estas cuatro, también solo para estadísticas.", NewStop: "Si no participas, tampoco se envía lo de antes.",
	Items: []string{
		"Las versiones de Shikigami y de su app",
		"El sistema y el chip",
		"El idioma",
		"Qué tipos de app de chat están conectados",
		"Si la guardia está activa",
		"La semana en que se instaló y si es el primer envío de esta semana y de este mes",
		"Hasta dónde llegó la configuración: instalado, una app de chat conectada, guardia activada",
		"Si en el último día se envió algo y si se escribió algún borrador",
		"Qué tipos de fallo hubo en el último día: sesión caducada, leer, enviar, IA, actualización",
		"Si usa Claude, Codex o ambos",
	},
	Never:    "No se recoge nada de tus chats, ni nombres, cuentas, archivos o el texto de los errores. El servidor deduce el país de la dirección de red y no guarda la dirección.",
	Rules:    "El primer envío sale pasadas 24 horas.",
	Free:     "Sin participar también funciona todo, y no se te volverá a preguntar.",
	NewTitle: "¿Puede el recuento anónimo incluir cuatro cosas más?",
	NewWhy:   "Ya participas en el recuento anónimo, una vez al día. Esta versión quiere añadir cuatro cosas.",
	NewRules: "Si participas, lo nuevo se envía pasadas 24 horas. Hasta que elijas, solo se envía lo de antes.",
	Short:    "Como mucho una vez al día, solo para estadísticas, sin nada de tus chats, ni nombres ni cuentas. Sin participar también funciona todo.", Open: "Ver qué se envía", Change: "Puedes cambiarlo en Ajustes.",
	No: "No participar", Yes: "Participar", Look: "Ver el texto exacto", Hide: "Ocultar el texto",
	Setting: "Recuento anónimo", On: "Como mucho una vez al día, sin cuentas ni nada de tus chats", Off: "Desactivado. No se envía nada", Asks: "Aún no has elegido. No se ha enviado nada",
	Waits:  func(t time.Time) string { return "El primer informe sale después del " + since("es", t) },
	Banned: "Bloqueado", ByAdmin: "Bloqueado por tu administrador",
	Reason: func(by, path string) string {
		if by == "environment" {
			return "La variable DO_NOT_TRACK o SHIKIGAMI_NO_STATS"
		}
		return "Por este archivo: " + path
	},
	What: "Ver qué se envía", Next: func(t time.Time) string {
		return "Esto sale después del " + since("es", t) + ", con lo del último día tal como esté entonces"
	}, Like: "Si participas, sale un informe como este",
	Kept: "Hay algo nuevo que espera tu respuesta. Hasta entonces se envía lo mismo que antes",
}
