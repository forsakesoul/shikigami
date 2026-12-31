package words

import "time"

// Stats is what the app says of the anonymous count. site/privacy.ts and
// src/stats.ts say the same: change them together.
type Stats struct {
	Title, Why, Free string
	// Points sum it up: first what is not collected, then what is.
	Points []Point
	// Items is everything that is reported, a line each. The last NewItems are
	// what the newest explanation adds: whoever agreed before is asked for those
	// alone, in the words that begin with New, below the first of Points.
	Items                               []string
	Rules                               string
	NewTitle, NewWhy, NewFree, NewRules string
	NewPoints                           []Point
	// All and NewAll open the list, Look the very text.
	All, NewAll, Fold, Look, Hide string
	// Short and Open are of the card that stays after the window was closed.
	Short, Open, Change    string
	No, Yes                string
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

// Point is one of the lines beside a picture.
type Point struct{ Title, Text string }

// NewItems is how many the newest explanation added.
const NewItems = 4

var statsZh = Stats{
	Title: "我们想统计这些数据，你愿意吗？",
	Why:   "想知道有多少台电脑在用式神，用得顺不顺。",
	Free:  "不愿意也什么都能用，以后不再问。",
	Points: []Point{
		{"不收聊天内容", "名字、账号、文件和报错原文也不收"},
		{"报这台电脑用到了哪一步", "版本、系统、语言、哪周装的，连了哪几种聊天软件，值班开没开，设置到哪步，用 Claude 还是 Codex"},
		{"报前一天顺不顺", "有没有发过消息、写过草稿，出过哪类故障"},
	},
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
	Rules:    "每天最多报一次，只用来统计。愿意的话，24 小时以后才报第一次。服务器用网络地址认出是哪个国家，地址不存。",
	NewTitle: "我们想多统计四项数据，你愿意吗？",
	NewWhy:   "你之前同意过每天报一次匿名统计。",
	NewFree:  "不愿意的话，原来那些也会停，功能照样都能用，以后不再问。",
	NewPoints: []Point{
		{"多报四项", "设置到哪步，用 Claude 还是 Codex，前一天有没有发过消息、写过草稿，出过哪类故障"},
		{"没选之前不变", "只报原来那些"},
	},
	NewRules: "只用来统计。愿意的话，24 小时以后才报新的四项。服务器用网络地址认出是哪个国家，地址不存。",
	All:      "看全部 10 项", NewAll: "看全部 4 项", Fold: "收起", Look: "看看要发的原文", Hide: "收起原文",
	Short: "每天最多报一次，只用来统计，不收聊天内容、名字和账号。不愿意也什么都能用。", Open: "看看报什么", Change: "以后想改，在设置里。",
	No: "不愿意", Yes: "愿意",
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
	}, Like: "愿意的话，会发出这样一份",
	Kept: "新加了几项，等你同意才报。现在只报原来那些",
}

var statsEn = Stats{
	Title: "May we count these things?",
	Why:   "We would like to know how many computers use Shikigami and whether it runs well there.",
	Free:  "If you would rather not, everything still works and we will not ask again.",
	Points: []Point{
		{"Nothing from your chats", "No names, accounts, files or error messages either"},
		{"How far this computer has got", "Versions, system, language, week of installation, kinds of chat app connected, on-call on or off, setup, Claude or Codex"},
		{"How the last day went", "Whether anything was sent or drafted, and which kinds of fault there were"},
	},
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
	Rules:    "Once a day at most, for statistics only. If you are fine with it, the first report goes out after 24 hours. The server tells the country from the network address and does not store the address.",
	NewTitle: "May we count four more things?",
	NewWhy:   "You agreed to an anonymous count once a day.",
	NewFree:  "If you would rather not, that one stops too. Everything still works, and we will not ask again.",
	NewPoints: []Point{
		{"Four more things", "Setup, Claude or Codex, whether anything was sent or drafted in the last day, and which kinds of fault there were"},
		{"Nothing changes until you choose", "Only the earlier things are reported"},
	},
	NewRules: "For statistics only. If you are fine with it, the four new ones are reported after 24 hours. The server tells the country from the network address and does not store the address.",
	All:      "See all 10", NewAll: "See all 4", Fold: "Show less", Look: "See the very text", Hide: "Hide the text",
	Short: "Once a day at most, for statistics only, nothing from your chats, no names or accounts. Everything works without it too.", Open: "See what is sent", Change: "You can change it in Settings.",
	No: "I’d rather not", Yes: "I’m fine with it",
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
	}, Like: "If you are fine with it, a report like this goes out",
	Kept: "There is something new that waits for your word. Until then it reports what it did before",
}

var statsJa = Stats{
	Title: "次のデータを集計してもよいですか？",
	Why:   "式神が何台のパソコンで使われ、問題なく動いているかを知るためです。",
	Free:  "断ってもすべて使えます。今後は確認しません。",
	Points: []Point{
		{"チャットの内容は集めません", "名前、アカウント、ファイル、エラーの文面も集めません"},
		{"このパソコンでどこまで使っているか", "バージョン、OS、言語、インストールした週、接続中のチャットアプリの種類、当番のオン・オフ、設定の進み具合、Claude か Codex か"},
		{"直近 1 日が順調だったか", "送信や下書きがあったか、どの種類の不具合が起きたか"},
	},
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
	Rules:    "1 日 1 回まで、集計にだけ使います。同意した場合、最初に送るのは 24 時間後です。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。",
	NewTitle: "あと 4 項目、集計してもよいですか？",
	NewWhy:   "1 日 1 回の匿名の集計には、以前に同意しています。",
	NewFree:  "断った場合は、これまでの項目も送りません。それでもすべて使え、今後は確認しません。",
	NewPoints: []Point{
		{"増えるのは 4 項目", "設定の進み具合、Claude か Codex か、直近 1 日に送信や下書きがあったか、どの種類の不具合が起きたか"},
		{"選ぶまでは変わりません", "これまでの項目だけを送ります"},
	},
	NewRules: "集計にだけ使います。同意した場合、新しい 4 項目を送るのは 24 時間後です。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。",
	All:      "10 項目をすべて見る", NewAll: "4 項目をすべて見る", Fold: "項目を閉じる", Look: "送る内容の原文を見る", Hide: "原文を閉じる",
	Short: "1 日 1 回まで、集計にだけ使います。チャットの内容、名前、アカウントは集めません。断ってもすべて使えます。", Open: "送る内容を見る", Change: "あとから設定で変更できます。",
	No: "遠慮します", Yes: "かまいません",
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
	}, Like: "同意すると、このような内容を送ります",
	Kept: "新しい項目があります。同意するまでは、これまでの項目だけを送ります",
}

var statsEs = Stats{
	Title: "¿Te parece bien que contemos estos datos?",
	Why:   "Queremos saber en cuántos ordenadores se usa Shikigami y si funciona bien.",
	Free:  "Si prefieres que no, todo sigue funcionando y no te lo volveremos a preguntar.",
	Points: []Point{
		{"Nada de tus chats", "Tampoco nombres, cuentas, archivos ni el texto de los errores"},
		{"Hasta dónde ha llegado este ordenador", "Versiones, sistema, idioma, semana de instalación, tipos de app de chat conectados, guardia activa o no, configuración, Claude o Codex"},
		{"Cómo fue el último día", "Si se envió algo o se escribió algún borrador, y qué tipos de fallo hubo"},
	},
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
	Rules:    "Como mucho una vez al día, solo para estadísticas. Si te parece bien, el primer envío sale pasadas 24 horas. El servidor deduce el país de la dirección de red y no guarda la dirección.",
	NewTitle: "¿Te parece bien que contemos cuatro datos más?",
	NewWhy:   "Ya aceptaste un recuento anónimo, una vez al día.",
	NewFree:  "Si prefieres que no, ese también se detiene. Todo sigue funcionando y no te lo volveremos a preguntar.",
	NewPoints: []Point{
		{"Cuatro datos más", "La configuración, Claude o Codex, si en el último día se envió algo o se escribió algún borrador, y qué tipos de fallo hubo"},
		{"Nada cambia hasta que elijas", "Solo se envía lo de antes"},
	},
	NewRules: "Solo para estadísticas. Si te parece bien, los cuatro datos nuevos se envían pasadas 24 horas. El servidor deduce el país de la dirección de red y no guarda la dirección.",
	All:      "Ver los 10 datos", NewAll: "Ver los 4 datos", Fold: "Ver menos", Look: "Ver el texto exacto", Hide: "Ocultar el texto",
	Short: "Como mucho una vez al día, solo para estadísticas, sin nada de tus chats, ni nombres ni cuentas. Todo funciona igual si prefieres que no.", Open: "Ver qué se envía", Change: "Puedes cambiarlo en Ajustes.",
	No: "Prefiero que no", Yes: "Me parece bien",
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
	}, Like: "Si te parece bien, sale un informe como este",
	Kept: "Hay algo nuevo que espera tu respuesta. Hasta entonces se envía lo mismo que antes",
}
