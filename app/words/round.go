package words

import (
	"fmt"
	"time"

	"github.com/egoist/mygo/i18n"
)

// Round is what the page of the mails says of the AI going through them.
type Round struct {
	Start, Again, Stop, Starting          string
	Connect, JoinFirst, JoinSub           string
	Never, NeverSub, Clear, ClearSub      string
	Title, Sub                            string
	Going                                 func(done, total int) string
	Last, Stopped                         func(ago string) string
	Read, Withheld                        func(n int) string
	More                                  string
	Unread                                func(mailboxes string) string
	Kinds                                 map[string]string
	Due                                   func(time.Time) string
	NoText, Draft, Hide, DraftSub         string
	CopyDraft, Dismiss                    string
	Look, Shut, Gmail, Note, Noted, Empty string
	// Work opens a session for a mail, Together one for several; GoTo shows it.
	Work, GoTo, Tick, Untick, Alone, Opening string
	Together                                 func(n int) string
	// Troubles are why there is no result, and Asks what to tell a session so
	// that it sees to it.
	Troubles, Asks map[string]string
	CopyAsk        string
}

// Because says why there is no result.
func (x Round) Because(trouble string) string {
	if s := x.Troubles[trouble]; s != "" {
		return s
	}
	return x.Troubles["failed"]
}

func date(tag string, t time.Time) string {
	return i18n.FormatDate(tag, t, i18n.DateOptions{Skeleton: "MMMd"})
}

func oneOrMany(one, many string) func(int) string {
	return func(n int) string {
		if n == 1 {
			return one
		}
		return fmt.Sprintf(many, n)
	}
}

var roundZh = Round{
	Work: "开会话处理", GoTo: "去会话", Tick: "选上", Untick: "取消选择", Alone: "单独的", Opening: "正在开会话，要几秒", Together: func(n int) string { return fmt.Sprintf("%d 封一起开会话", n) },
	Look: "看信", Shut: "收起", Gmail: "在 Gmail 里打开", Note: "记提醒", Noted: "已记进日程", Empty: "这封信没有文字内容",
	Start: "让 AI 过一遍", Again: "再过一遍", Stop: "停下", Starting: "正在读信…",
	Connect: "接上邮箱", JoinFirst: "先接上一个邮箱", JoinSub: "QQ、163、Gmail、iCloud 和多数公司邮箱都可以。微软的邮箱现在还接不上",
	Never: "让 AI 替你看一遍邮件", NeverSub: "读最近 7 天的信，挑出谁在等你回、哪件事有期限、哪封像是漏看了。\n不发送，也不改邮箱里的任何东西",
	Clear: "没有要你处理的信", ClearSub: "有新信以后，可以再过一遍",
	Title: "要你处理的", Sub: "草稿不会自己发出去。邮箱里的信没有动过，也没有标成已读。",
	Going: func(done, total int) string { return fmt.Sprintf("正在看，%d / %d 封", done, total) },
	Last:  func(ago string) string { return ago + "看过" }, Stopped: func(ago string) string { return ago + "停下，剩下的下次接着看" },
	Read:     func(n int) string { return fmt.Sprintf("新看了 %d 封", n) },
	Withheld: func(n int) string { return fmt.Sprintf("%d 封涉及密码或验证码，正文没给 AI", n) },
	More:     "信太多，这次先看了最新的，再过一遍会接着看", Unread: named("这些邮箱没读到：%s"),
	Kinds: map[string]string{"reply": "等你回", "due": "有期限", "missed": "像是漏看了"}, Due: func(t time.Time) string { return date("zh-Hans", t) + "前" },
	NoText: "涉及密码或验证码，AI 只看了标题", Draft: "看草稿", Hide: "收起草稿", DraftSub: "方括号里的要你自己填",
	CopyDraft: "复制草稿", Dismiss: "不用管",
	Troubles: map[string]string{
		"no_cli": "这台 Mac 还没装读邮件的工具 mail-use。把下面这句话发给任何一个会话，它会替你装好。", "no_account": "mail-use 里还没有邮箱。把下面这句话发给任何一个会话，它会带你登录。",
		"tool": "mail-use 出错了，没有读到邮箱。把下面这句话发给任何一个会话，它会查。", "unread": "邮箱读不了，多半是授权码过期了。把下面这句话发给任何一个会话，它会查。", "service": "值班服务没在运行，所以没人去看。先到首页把它打开，再点一次。",
		"cut": "上次没看完就断了，看过的都留着。再点一次会接着看。", "start": "读信要用 {AI}，但它打不开，也可能还没装。把下面这句话发给任何一个会话，它会查。",
		"old": "这台 Mac 上的 {AI} 版本不合适{OLD}，没法保证它只读信、不做别的，所以没有开始。把下面这句话发给任何一个会话。", "signin": "{AI} 的登录过期了。把下面这句话发给任何一个会话，它会带你重新登录。",
		"key": "{AI} 缺 key，读不了信。到「设置 > AI 和回复」看缺哪个，补上后再点一次。", "net": "{AI} 连不上它的服务器。检查网络；要走代理的话，把 HTTPS_PROXY 写进 ~/.zshrc，再点一次。",
		"model": "{AI} 现在选的模型用不了。把下面这句话发给任何一个会话，它会替你换一个。", "quota": "{AI} 的额度用完了。等额度恢复以后再点一次，看过的不会重看。", "slow": "AI 太久没有回应，先停了。过一会儿再点一次，看过的不会重看。", "failed": "这次没看成。再点一次试试，看过的不会重看。",
	},
	Asks: map[string]string{
		"model": "{AI} 现在的模型用不了，帮我换一个能用的", "no_cli": "帮我装好 mail-use，再带我登录邮箱", "no_account": "带我在 mail-use 里登录邮箱", "tool": "mail-use 读邮箱时出错了，帮我查一下原因", "unread": "检查一下 mail-use 的登录，邮箱读不了",
		"start": "{AI} 打不开，帮我看看，没装就装好并登录", "old": "帮我把 {AI} 升级到最新版", "signin": "带我重新登录 {AI}",
	},
	CopyAsk: "复制这句话",
}

var roundEn = Round{
	Work: "Open a session", GoTo: "Go to the session", Tick: "Select", Untick: "Clear selection", Alone: "On their own", Opening: "Opening the session, this takes a few seconds", Together: oneOrMany("Open a session for 1", "One session for all %d"),
	Look: "Read it", Shut: "Close it", Gmail: "Open in Gmail", Note: "Remind me", Noted: "Noted in Dates", Empty: "This mail has no text",
	Start: "Have AI go through it", Again: "Go through it again", Stop: "Stop", Starting: "Reading your mail…",
	Connect: "Connect a mailbox", JoinFirst: "Connect a mailbox first", JoinSub: "Gmail, iCloud, Yahoo, QQ, 163 and most company mail work.\nMicrosoft mailboxes cannot be connected yet",
	Never: "Have AI go through your mail", NeverSub: "It reads the last 7 days and picks out who waits for you, what has a deadline\nand what you may have missed. It sends nothing and changes nothing in your mailbox",
	Clear: "No mail needs you", ClearSub: "Go through it again once there is new mail",
	Title: "Needs you", Sub: "Drafts are never sent by themselves. Nothing in your mailbox was changed or marked as read.",
	Going: func(done, total int) string { return fmt.Sprintf("Reading, %d of %d", done, total) },
	Last:  func(ago string) string { return "Looked " + ago }, Stopped: func(ago string) string { return "Stopped " + ago + ", the rest comes next time" },
	Read:     oneOrMany("1 new mail read", "%d new mails read"),
	Withheld: oneOrMany("1 is about a password or code, so AI did not get its text", "%d are about passwords or codes, so AI did not get their text"),
	More:     "Too much mail for one go: the newest was read, the next go takes the rest", Unread: named("Could not read: %s"),
	Kinds: map[string]string{"reply": "Waits for you", "due": "Deadline", "missed": "Maybe missed"}, Due: func(t time.Time) string { return "by " + date("en", t) },
	NoText: "About a password or code; AI saw only the subject", Draft: "Show draft", Hide: "Hide draft", DraftSub: "Fill in what stands in brackets",
	CopyDraft: "Copy draft", Dismiss: "Never mind",
	Troubles: map[string]string{
		"no_cli": "mail-use, which reads mail, is not on this Mac yet. Send any session the sentence below and it sets it up for you.", "no_account": "There is no mailbox in mail-use yet. Send any session the sentence below and it walks you through signing in.",
		"tool": "mail-use failed, so no mailbox was read. Send any session the sentence below and it finds out.", "unread": "The mailbox cannot be read; its password has probably expired. Send any session the sentence below and it finds out.", "service": "The on-call service is not running, so nobody would read. Start it on the Home page, then try again.",
		"cut": "The last go broke off. What was read is kept, and trying again goes on from there.", "start": "{AI}, which reads the mail, does not start or is not on this Mac. Send any session the sentence below and it finds out.",
		"old": "This version of {AI}{OLD} cannot be held to reading only, so nothing was started. Send any session the sentence below.", "signin": "{AI} is signed out. Send any session the sentence below and it walks you through signing in.",
		"key": "{AI} has no key and cannot read the mail. Settings > AI and replies says which one is missing. Add it, then try again.", "net": "{AI} cannot reach its server. Check the network. If you use a proxy, put HTTPS_PROXY into ~/.zshrc, then try again.",
		"model": "{AI} cannot use the model it is set to. Send any session the sentence below and it picks another.", "quota": "Your {AI} usage limit is reached. Try again once it resets; nothing is read twice.", "slow": "AI took too long to answer. Try again in a while; nothing is read twice.", "failed": "That did not work. Try again; nothing is read twice.",
	},
	Asks: map[string]string{
		"model": "{AI} cannot use its current model, switch it to one that works", "no_cli": "Set up mail-use for me and help me sign in to my mailbox", "no_account": "Help me sign in to my mailbox in mail-use", "tool": "mail-use fails when it reads my mailbox, find out why", "unread": "Check the mail-use sign-in, my mailbox cannot be read",
		"start": "{AI} does not start, find out why, and install it and help me sign in if it is missing", "old": "Update {AI} to the newest version for me", "signin": "Help me sign in to {AI} again",
	},
	CopyAsk: "Copy the sentence",
}

var roundJa = Round{
	Work: "セッションで対応", GoTo: "セッションへ", Tick: "選択", Untick: "選択を解除", Alone: "個別のメール", Opening: "セッションを開いています。数秒かかります", Together: func(n int) string { return fmt.Sprintf("%d 通を 1 つのセッションで", n) },
	Look: "メールを読む", Shut: "閉じる", Gmail: "Gmail で開く", Note: "リマインドする", Noted: "予定に記録済み", Empty: "このメールに本文はありません",
	Start: "AI に目を通してもらう", Again: "もう一度目を通す", Stop: "止める", Starting: "メールを読んでいます…",
	Connect: "メールを接続", JoinFirst: "まずメールを接続してください", JoinSub: "Gmail、iCloud、Yahoo、QQ、163 と、多くの会社のメールに対応しています。\nMicrosoft のメールはまだ接続できません",
	Never: "AI にメールへ目を通してもらう", NeverSub: "直近 7 日分を読み、返信待ちの相手、期限のある用件、見落としていそうなメールを選び出します。\n送信はせず、メールボックスも変更しません",
	Clear: "対応が必要なメールはありません", ClearSub: "新しいメールが届いたら、もう一度目を通せます",
	Title: "対応が必要", Sub: "下書きが勝手に送られることはありません。メールボックスは変更せず、既読にもしていません。",
	Going: func(done, total int) string { return fmt.Sprintf("確認中、%d / %d 通", done, total) },
	Last:  func(ago string) string { return ago + "に確認" }, Stopped: func(ago string) string { return ago + "に中断、残りは次回" },
	Read: func(n int) string { return fmt.Sprintf("新たに %d 通を確認", n) },
	Withheld: func(n int) string {
		return fmt.Sprintf("%d 通はパスワードや認証コードに関わるため、本文は AI に渡していません", n)
	},
	More: "メールが多いため、新しいものから確認しました。もう一度押すと続きを読みます", Unread: named("読めなかったメールボックス：%s"),
	Kinds: map[string]string{"reply": "返信待ち", "due": "期限あり", "missed": "見落としかも"}, Due: func(t time.Time) string { return date("ja", t) + "まで" },
	NoText: "パスワードや認証コードに関わるため、AI は件名だけを見ました", Draft: "下書きを見る", Hide: "下書きを閉じる", DraftSub: "角かっこの中はご自身で埋めてください",
	CopyDraft: "下書きをコピー", Dismiss: "対応しない",
	Troubles: map[string]string{
		"no_cli": "メールを読むための mail-use がこの Mac にありません。下の文をどれかのセッションに送ると、代わりに用意します。", "no_account": "mail-use にメールボックスがまだありません。下の文をどれかのセッションに送ると、ログインを案内します。",
		"tool": "mail-use でエラーが起き、メールボックスを読めませんでした。下の文をどれかのセッションに送ると調べます。", "unread": "メールボックスを読めません。パスワードの期限切れかもしれません。下の文をどれかのセッションに送ると調べます。", "service": "当番サービスが動いていないため、確認できません。ホームで起動してから、もう一度押してください。",
		"cut": "前回は途中で切れました。読んだ分は残っていて、もう一度押すと続きから読みます。", "start": "メールを読むための {AI} を起動できないか、この Mac に入っていません。下の文をどれかのセッションに送ると調べます。",
		"old": "この {AI} のバージョン{OLD}では「読むだけ」に制限できないため、開始しませんでした。下の文をどれかのセッションに送ってください。", "signin": "{AI} のログインが切れています。下の文をどれかのセッションに送ると、ログインを案内します。",
		"key": "{AI} のキーがないため、メールを読めません。「設定 > AI と返信」で足りないものを確認し、追加してからもう一度押してください。", "net": "{AI} がサーバーに接続できません。ネットワークを確認してください。プロキシを使う場合は HTTPS_PROXY を ~/.zshrc に書いてから、もう一度押してください。",
		"model": "{AI} で選ばれているモデルを使えません。下の文をどれかのセッションに送ると、別のモデルに切り替えます。", "quota": "{AI} の利用上限に達しました。回復してからもう一度押してください。読んだメールは読み直しません。", "slow": "AI の応答が遅いため中断しました。しばらくしてからもう一度押してください。読んだメールは読み直しません。", "failed": "うまくいきませんでした。もう一度押してください。読んだメールは読み直しません。",
	},
	Asks: map[string]string{
		"model": "{AI} の今のモデルが使えないので、使えるものに切り替えて", "no_cli": "mail-use を用意して、メールボックスへのログインを手伝って", "no_account": "mail-use でメールボックスへのログインを手伝って", "tool": "mail-use がメールボックスを読むときにエラーになるので、原因を調べて", "unread": "メールボックスを読めないので、mail-use のログインを確認して",
		"start": "{AI} が起動しないので調べて。入っていなければ用意してログインを手伝って", "old": "{AI} を最新版に更新して", "signin": "{AI} へのログインをもう一度手伝って",
	},
	CopyAsk: "この文をコピー",
}

var roundEs = Round{
	Work: "Abrir una sesión", GoTo: "Ir a la sesión", Tick: "Elegir", Untick: "Quitar selección", Alone: "Por separado", Opening: "Abriendo la sesión, tarda unos segundos", Together: oneOrMany("Una sesión para 1", "Una sesión para los %d"),
	Look: "Leer", Shut: "Cerrar", Gmail: "Abrir en Gmail", Note: "Recordármelo", Noted: "Anotado en Fechas", Empty: "Este correo no tiene texto",
	Start: "Que la IA lo revise", Again: "Revisar otra vez", Stop: "Parar", Starting: "Leyendo el correo…",
	Connect: "Conectar un buzón", JoinFirst: "Conecta primero un buzón", JoinSub: "Funcionan Gmail, iCloud, Yahoo, QQ, 163 y la mayoría del correo de empresa.\nLos buzones de Microsoft aún no se pueden conectar",
	Never: "Que la IA revise tu correo", NeverSub: "Lee los últimos 7 días y señala quién espera tu respuesta, qué tiene plazo\ny qué se te pudo pasar. No envía nada ni cambia nada en tu buzón",
	Clear: "Ningún correo te necesita", ClearSub: "Cuando llegue correo nuevo, puedes revisarlo otra vez",
	Title: "Te necesitan", Sub: "Los borradores nunca se envían solos. No se cambió nada en tu buzón ni se marcó como leído.",
	Going: func(done, total int) string { return fmt.Sprintf("Leyendo, %d de %d", done, total) },
	Last:  func(ago string) string { return "Revisado " + ago }, Stopped: func(ago string) string { return "parado " + ago + ", el resto queda para la próxima" },
	Read:     oneOrMany("1 correo nuevo leído", "%d correos nuevos leídos"),
	Withheld: oneOrMany("1 trata de contraseñas o códigos y la IA no recibió su texto", "%d tratan de contraseñas o códigos y la IA no recibió su texto"),
	More:     "Hay demasiado correo para una vez: se leyó lo más nuevo y la próxima sigue con el resto", Unread: named("No se pudo leer: %s"),
	Kinds: map[string]string{"reply": "Espera respuesta", "due": "Con plazo", "missed": "Quizá se te pasó"}, Due: func(t time.Time) string { return "antes del " + date("es", t) },
	NoText: "Trata de una contraseña o un código; la IA solo vio el asunto", Draft: "Ver borrador", Hide: "Ocultar borrador", DraftSub: "Completa lo que va entre corchetes",
	CopyDraft: "Copiar borrador", Dismiss: "No hace falta",
	Troubles: map[string]string{
		"no_cli": "En este Mac falta mail-use, que lee el correo. Envía la frase de abajo a cualquier sesión y lo instalará por ti.", "no_account": "Aún no hay ningún buzón en mail-use. Envía la frase de abajo a cualquier sesión y te guiará para entrar.",
		"tool": "mail-use falló y no se leyó ningún buzón. Envía la frase de abajo a cualquier sesión y lo mirará.", "unread": "No se puede leer el buzón; quizá caducó la contraseña. Envía la frase de abajo a cualquier sesión y lo mirará.", "service": "El servicio de guardia no está en marcha y nadie leería. Inícialo en Inicio y prueba otra vez.",
		"cut": "La última revisión se cortó. Lo leído se conserva y, si pruebas otra vez, sigue desde ahí.", "start": "{AI}, que lee el correo, no arranca o no está en este Mac. Envía la frase de abajo a cualquier sesión y lo mirará.",
		"old": "Esta versión de {AI}{OLD} no se puede limitar a solo leer, así que no se empezó. Envía la frase de abajo a cualquier sesión.", "signin": "{AI} no tiene la sesión iniciada. Envía la frase de abajo a cualquier sesión y te guiará para entrar.",
		"key": "A {AI} le falta la clave y no puede leer el correo. Ajustes > IA y respuestas dice cuál. Ponla y prueba otra vez.", "net": "{AI} no llega a su servidor. Revisa la red. Si usas un proxy, pon HTTPS_PROXY en ~/.zshrc y prueba otra vez.",
		"model": "{AI} no puede usar el modelo elegido. Envía la frase de abajo a cualquier sesión y pondrá otro.", "quota": "Se agotó tu límite de uso de {AI}. Prueba cuando se renueve; nada se lee dos veces.", "slow": "La IA tardó demasiado en responder. Prueba dentro de un rato; nada se lee dos veces.", "failed": "No salió bien. Prueba otra vez; nada se lee dos veces.",
	},
	Asks: map[string]string{
		"model": "{AI} no puede usar su modelo actual, cámbialo por uno que funcione", "no_cli": "Instálame mail-use y ayúdame a entrar en mi buzón", "no_account": "Ayúdame a entrar en mi buzón con mail-use", "tool": "mail-use falla al leer mi buzón, averigua por qué", "unread": "Revisa el acceso de mail-use, no se puede leer mi buzón",
		"start": "{AI} no arranca, mira por qué; si falta, instálalo y ayúdame a iniciar sesión", "old": "Actualízame {AI} a la última versión", "signin": "Ayúdame a iniciar sesión en {AI} otra vez",
	},
	CopyAsk: "Copiar la frase",
}
