package words

// Receive is what reads the chat apps for the sessions that wait there.
type Receive struct {
	Title, Sub string
	Every      func(seconds int) string
	Idle       string // nothing looks now
	Stale      string // the login item starts another copy
	Busy       string
	Failed     string
	// X watches the notifications there, in the Chrome user of XIn.
	XTitle          string
	XOff, XNew      string
	XIn             func(browser string) string
	XStopped        string
	Comments        string
	CommentsSub     string
	Hooks, HooksSub string
	HookOf          func(host string) string
	HookOn, HookOff string
}

var receiveZh = Receive{
	Title: "开机后自动收消息", Sub: "会话在等回复时，登录这台电脑就接着看。关着时，要等会话再用到它才看",
	Every: numbered("现在每 ", " 秒看一次，聊得多时更勤"), Idle: "现在没有会话在等，没在看",
	Stale: "登录时启动的是另一份式神，重新打开就换成这一份", Busy: "正在改…", Failed: "没改成，可以再试一次",
	XTitle: "盯着 X 上的回复", XOff: "没有打开。打开后，X 上有人回你会叫醒在等的会话", XNew: "没有打开。跟任何一个会话说「帮我盯着 X 上的回复」，它会问你用哪个 Chrome 用户",
	XIn: func(b string) string {
		return "用 Chrome 里的「" + b + "」看，大约 5 分钟一次，23 点到 8 点不看"
	}, XStopped: "自己停了，可能是 X 退出了登录。重新打开就接着看",
	Comments: "X 上的公开回复可以发", CommentsSub: "关着时只写草稿。开着，会话也要你同意那一条才发",
	Hooks: "飞书发完提醒盯回复", HooksSub: "会话自己在飞书发了消息，式神提醒它等对方回。会改这个工具的设置文件，改前留一份备份",
	HookOf: func(h string) string { return h + " 里" }, HookOn: "已装上", HookOff: "没有装",
}

var receiveEn = Receive{
	Title: "Read messages from login on", Sub: "While a session waits for an answer, reading goes on once you sign in to this computer. When off, it waits until a session needs it again",
	Every: numbered("Looks every ", " seconds now, more often while people are talking"), Idle: "No session waits, so nothing looks now",
	Stale: "At login another copy of Shikigami starts. Turn it on again to use this one", Busy: "Changing…", Failed: "That did not work, you can try again",
	XTitle: "Watch the replies on X", XOff: "Off. When on, a reply to you on X wakes the session that waits", XNew: "Off. Tell any session “watch the replies on X for me”, and it asks which Chrome user to use",
	XIn: func(b string) string {
		return "Looks in the Chrome user “" + b + "”, about every 5 minutes, not from 23:00 to 8:00"
	}, XStopped: "It stopped by itself, X may have signed out. Turn it on again to go on",
	Comments: "Public replies on X can be sent", CommentsSub: "When off, they are drafts only. When on, a session still needs your yes to each one",
	Hooks: "Wait for the answer after writing in Lark", HooksSub: "When a session wrote in Lark itself, Shikigami reminds it to wait for the answer. This changes the settings file of that tool, with a copy kept first",
	HookOf: func(h string) string { return "In " + h }, HookOn: "Installed", HookOff: "Not installed",
}

var receiveJa = Receive{
	Title: "ログイン後にメッセージを自動で受信", Sub: "返事を待つセッションがあれば、このパソコンにログインすると確認を再開します。オフの間は、セッションが次に使うまで確認しません",
	Every: numbered("今は ", " 秒ごとに確認。会話が多いときはもっと頻繁です"), Idle: "待っているセッションがないので、確認していません",
	Stale: "ログイン時に別の式神が起動します。もう一度オンにすると、こちらに切り替わります", Busy: "変更中…", Failed: "変更できませんでした。もう一度お試しください",
	XTitle: "X の返信を見ておく", XOff: "オフです。オンにすると、X で返信が来たときに待っているセッションを起こします", XNew: "オフです。どれかのセッションに「X の返信を見ておいて」と言うと、使う Chrome ユーザーを聞かれます",
	XIn: func(b string) string {
		return "Chrome の「" + b + "」で約 5 分ごとに確認します。23 時から 8 時は確認しません"
	}, XStopped: "自動で止まりました。X からログアウトした可能性があります。もう一度オンにすると再開します",
	Comments: "X での公開返信を送信できる", CommentsSub: "オフの間は下書きだけです。オンでも、セッションは 1 件ごとにあなたの同意が必要です",
	Hooks: "Lark で送信後、返事を待つよう知らせる", HooksSub: "セッションが自分で Lark に送信したとき、返事を待つよう式神が知らせます。そのツールの設定ファイルを変更し、先に控えを残します",
	HookOf: func(h string) string { return h }, HookOn: "インストール済み", HookOff: "未インストール",
}

var receiveEs = Receive{
	Title: "Leer mensajes desde el inicio de sesión", Sub: "Si una sesión espera respuesta, se sigue leyendo al iniciar sesión en este ordenador. Si está apagado, se espera a que una sesión lo necesite de nuevo",
	Every: numbered("Ahora mira cada ", " segundos, más a menudo cuando hay conversación"), Idle: "Ninguna sesión espera, así que ahora no se mira",
	Stale: "Al iniciar sesión arranca otra copia de Shikigami. Enciéndelo de nuevo para usar esta", Busy: "Cambiando…", Failed: "No funcionó, puedes intentarlo de nuevo",
	XTitle: "Vigilar las respuestas en X", XOff: "Apagado. Encendido, una respuesta en X despierta a la sesión que espera", XNew: "Apagado. Di a cualquier sesión «vigila las respuestas en X» y te preguntará qué usuario de Chrome usar",
	XIn: func(b string) string {
		return "Mira en el usuario de Chrome «" + b + "», cada 5 minutos más o menos, no de 23:00 a 8:00"
	}, XStopped: "Se paró solo, puede que X cerrara la sesión. Enciéndelo de nuevo para seguir",
	Comments: "Se pueden enviar respuestas públicas en X", CommentsSub: "Apagado, son solo borradores. Encendido, una sesión sigue necesitando tu sí para cada una",
	Hooks: "Esperar la respuesta tras escribir en Lark", HooksSub: "Cuando una sesión escribe en Lark, Shikigami le recuerda que espere la respuesta. Cambia el archivo de ajustes de esa herramienta y antes guarda una copia",
	HookOf: func(h string) string { return "En " + h }, HookOn: "Instalado", HookOff: "Sin instalar",
}
