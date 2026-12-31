package words

import "time"

// Stats is what the app says of the anonymous count. site/privacy.ts and
// src/stats.ts say the same: change them together.
type Stats struct {
	Title, Text, No, Yes, Look string
	Setting, On, Off, Asks     string
	Waits                      func(t time.Time) string
	Banned, ByAdmin            string
	// Why is a ban's reason, by who did it.
	Why  func(by, path string) string
	What string
	Next func(t time.Time) string
	Like string
	// New is for whoever takes part already: what this version adds. Kept is
	// how it stands until they have seen it.
	NewTitle, New, Kept string
}

var statsZh = Stats{
	Title: "每天报一次匿名统计",
	Text:  "我们想知道有多少台电脑在用式神。每台每天最多报一次：式神和 App 的版本、系统和芯片、界面语言、连了哪几种聊天软件、值班开没开、哪一周装的、是不是本周和本月第一次。还有设置走到了哪一步，前一天有没有发过消息、有没有写过草稿，出过哪类故障，用的是 Claude 还是 Codex。没有编号、账号、名字、聊天内容和报错原文。国家由服务器从网络地址认出来，地址不存。24 小时以后才报第一次。随时能在设置里关掉。",
	No:    "不参加", Yes: "知道了", Look: "看看报什么",
	Setting: "匿名统计", On: "每天最多报一次，不含账号和聊天内容", Off: "已关掉，什么都不发", Asks: "你还没有选，什么都没发",
	Waits:  func(t time.Time) string { return since("zh-Hans", t) + " 以后报第一次" },
	Banned: "已禁止", ByAdmin: "已由管理员禁止",
	Why: func(by, path string) string {
		if by == "environment" {
			return "环境变量 DO_NOT_TRACK 或 SHIKIGAMI_NO_STATS"
		}
		return "因为有这个文件：" + path
	},
	What: "看看报了什么", Next: func(t time.Time) string {
		return since("zh-Hans", t) + " 以后会发出这一份，前一天的情况以那时为准"
	}, Like: "点了「知道了」以后，会发出这样一份",
	NewTitle: "匿名统计想多报几项",
	New:      "你已经在参加每天一次的匿名统计。这个版本想多报四项：设置走到了哪一步（装好、连上聊天软件、开了值班）；前一天有没有发过消息、有没有写过草稿；出过哪类故障；用的是 Claude 还是 Codex。只报有没有和是哪一类，不带聊天内容和报错原文。看过 24 小时以后才报新的几项，这之前照旧报原来那些。不想参加的话，点「不参加」就全部关掉。",
	Kept:     "新加了几项，等你看过才报。现在只报原来那些",
}

var statsEn = Stats{
	Title: "An anonymous count, once a day",
	Text:  "We would like to know how many computers use Shikigami. Each one reports once a day at most: the versions of Shikigami and this app, system and chip, language, which kinds of chat app are connected, whether on-call is on, the week it was installed in, and whether this is the first time this week and this month. Also how far the setup got, whether anything was sent and whether anything was drafted in the last day, which kinds of fault there were, and whether it uses Claude or Codex. No id, no account, no names, nothing from your chats, and not what an error said. The server tells the country from the network address and does not store the address. The first report goes out after 24 hours. You can turn it off in Settings at any time.",
	No:    "No, thanks", Yes: "Got it", Look: "See what is sent",
	Setting: "Anonymous count", On: "Once a day at most, without accounts or anything from your chats", Off: "Off. Nothing is sent", Asks: "You have not chosen yet. Nothing has been sent",
	Waits:  func(t time.Time) string { return "The first report goes out after " + since("en", t) },
	Banned: "Blocked", ByAdmin: "Blocked by your administrator",
	Why: func(by, path string) string {
		if by == "environment" {
			return "The variable DO_NOT_TRACK or SHIKIGAMI_NO_STATS"
		}
		return "Because of this file: " + path
	},
	What: "See what is sent", Next: func(t time.Time) string {
		return "This goes out after " + since("en", t) + ", with the last day as of then"
	}, Like: "After “Got it”, a report like this goes out",
	NewTitle: "The anonymous count would like to say a little more",
	New:      "You already take part in the anonymous count, once a day. This version would like to add four things: how far the setup got (installed, a chat app connected, on-call switched on), whether anything was sent and whether anything was drafted in the last day, which kinds of fault there were, and whether it uses Claude or Codex. Only yes or no and the kind, nothing from your chats and not what an error said. The new ones are reported from 24 hours after you saw this. Until then it stays as it was. If you would rather not take part, “No, thanks” turns all of it off.",
	Kept:     "There is something new to see first. Until then it reports what it did before",
}

var statsJa = Stats{
	Title: "1 日 1 回の匿名の集計",
	Text:  "式神が何台のパソコンで使われているかを知るためのものです。1 台につき 1 日 1 回まで、次の内容を送ります：式神とこのアプリのバージョン、OS とチップ、表示言語、接続しているチャットアプリの種類、当番がオンかどうか、インストールした週、今週と今月で最初かどうか。ほかに、設定がどこまで進んだか、直近 1 日に送信したかどうか、下書きを作ったかどうか、起きた不具合の種類、Claude と Codex のどちらを使っているか。番号、アカウント、名前、チャットの内容、エラーの文面は送りません。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。最初に送るのは 24 時間たってからです。設定でいつでもオフにできます。",
	No:    "参加しない", Yes: "わかりました", Look: "送る内容を見る",
	Setting: "匿名の集計", On: "1 日 1 回まで。アカウントやチャットの内容は含みません", Off: "オフです。何も送りません", Asks: "まだ選んでいません。何も送っていません",
	Waits:  func(t time.Time) string { return "最初に送るのは " + since("ja", t) + " 以降です" },
	Banned: "禁止されています", ByAdmin: "管理者が禁止しています",
	Why: func(by, path string) string {
		if by == "environment" {
			return "環境変数 DO_NOT_TRACK または SHIKIGAMI_NO_STATS"
		}
		return "このファイルがあるため：" + path
	},
	What: "送る内容を見る", Next: func(t time.Time) string {
		return since("ja", t) + " 以降にこの内容を送ります。直近 1 日の状況は、その時点のものになります"
	}, Like: "「わかりました」を押すと、このような内容を送ります",
	NewTitle: "匿名の集計で送る項目を増やします",
	New:      "1 日 1 回の匿名の集計に参加中です。このバージョンでは 4 つの項目を加えます：設定がどこまで進んだか（インストール、チャットアプリの接続、当番オン）、直近 1 日に送信したかどうかと下書きを作ったかどうか、起きた不具合の種類、Claude と Codex のどちらを使っているか。送るのは有無と種類だけで、チャットの内容やエラーの文面は含みません。新しい項目を送るのは、この説明を見てから 24 時間たったあとです。それまではこれまでどおりです。参加したくない場合は「参加しない」を押すと、すべてオフになります。",
	Kept:     "新しい項目があります。説明を見るまでは、これまでの項目だけを送ります",
}

var statsEs = Stats{
	Title: "Un recuento anónimo, una vez al día",
	Text:  "Queremos saber en cuántos ordenadores se usa Shikigami. Cada uno informa como mucho una vez al día de esto: las versiones de Shikigami y de esta app, el sistema y el chip, el idioma, qué tipos de app de chat están conectados, si la guardia está activa, la semana en que se instaló y si es la primera vez en esta semana y en este mes. También hasta dónde llegó la configuración, si en el último día se envió algo y si se escribió algún borrador, qué tipos de fallo hubo y si usa Claude o Codex. Sin identificador, cuentas, nombres, nada de tus chats ni el texto de los errores. El servidor deduce el país de la dirección de red y no guarda la dirección. El primer informe sale pasadas 24 horas. Puedes desactivarlo en Ajustes cuando quieras.",
	No:    "No participar", Yes: "Entendido", Look: "Ver qué se envía",
	Setting: "Recuento anónimo", On: "Como mucho una vez al día, sin cuentas ni nada de tus chats", Off: "Desactivado. No se envía nada", Asks: "Aún no has elegido. No se ha enviado nada",
	Waits:  func(t time.Time) string { return "El primer informe sale después del " + since("es", t) },
	Banned: "Bloqueado", ByAdmin: "Bloqueado por tu administrador",
	Why: func(by, path string) string {
		if by == "environment" {
			return "La variable DO_NOT_TRACK o SHIKIGAMI_NO_STATS"
		}
		return "Por este archivo: " + path
	},
	What: "Ver qué se envía", Next: func(t time.Time) string {
		return "Esto sale después del " + since("es", t) + ", con lo del último día tal como esté entonces"
	}, Like: "Tras «Entendido» sale un informe como este",
	NewTitle: "El recuento anónimo quiere añadir algo",
	New:      "Ya participas en el recuento anónimo, una vez al día. Esta versión quiere añadir cuatro cosas: hasta dónde llegó la configuración (instalado, una app de chat conectada, guardia activada), si en el último día se envió algo y si se escribió algún borrador, qué tipos de fallo hubo y si usa Claude o Codex. Solo sí o no y el tipo, sin nada de tus chats ni el texto de los errores. Lo nuevo se envía a partir de 24 horas después de que veas esto. Hasta entonces todo sigue igual. Si prefieres no participar, «No participar» lo desactiva todo.",
	Kept:     "Hay algo nuevo que ver. Hasta entonces se envía lo mismo que antes",
}
