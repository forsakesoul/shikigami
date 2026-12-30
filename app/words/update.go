package words

// Update is what is said about new versions.
type Update struct {
	Title, Auto, AutoSub     string
	App, Latest, Renewing    string
	IsOut, Waits             func(version string) string
	Stuck                    string
	LastCheck, Never, Failed string
	Check, Checking          string
	Ready, Found, Updated    func(version string) string
	Restart, Do, Close       string
	// Brew is said where Homebrew could look after the updates.
	Brew, BrewSub, Brewing, BrewFailed string
	// News is what a version of the app brought, in a sentence or two. What is
	// merged before its version is known stands under "next".
	News map[string]string
}

var updateEn = Update{
	Title: "Updates", Auto: "Update automatically", AutoSub: "New versions of the app, of Shikigami and of what you installed under Tools are installed by themselves, when nothing is being written or sent.",
	App: "App", Latest: "up to date", Renewing: "being updated",
	IsOut: func(v string) string { return v + " is out" }, Waits: func(v string) string { return v + " is installed and starts when the app reopens" },
	Stuck:     "could not update itself; Check now tries again",
	LastCheck: "Last check", Never: "Not yet", Failed: "The last try did not work. Check the network, then try again.",
	Check: "Check now", Checking: "Checking and updating…",
	Ready: func(v string) string { return v + " is installed" }, Found: func(v string) string { return v + " is out" }, Updated: func(v string) string { return "Updated to " + v },
	Restart: "Reopen", Do: "Update", Close: "Close",
	Brew: "Switch", BrewSub: "Homebrew is on this Mac. It can keep Shikigami and the app up to date. Settings and covered chats stay; on-call restarts once.", Brewing: "Switching to Homebrew…", BrewFailed: "That did not work. Nothing was changed, and updates go on as before. You can try again.",
	News: map[string]string{
		"next":   "New: an anonymous count. Once a day at most, Shikigami reports its versions, the system and which kinds of chat app are connected, without an account or anything from your chats. It starts 24 hours after “Got it” on the Overview; “No, thanks” beside it or Settings ends it. Drafted replies can take their voice from a Skill of yours: choose it in Settings, next to the AI. The pages have a new order, and Cmd+1 to Cmd+9 follow it. The menu bar icon says which chat app cannot be read and signs you in again.",
		"0.26.0": "More works without Lark now: the daily report, your own leave, who does what. Slack is connected here in the app, and groups in DingTalk can be covered. When on-call has no answer, it stays silent and tells you, instead of writing that you will get back to them.",
		"0.25.0": "A new Tools page shows what else your AI can learn, such as using your own Chrome, your phone or your mail. It says what comes with a tool, what it can see and which step is missing, and removes it again. Homebrew can keep Shikigami and the app up to date.",
		"0.24.0": "Before a leave you get a handover note that you check and send. Meetings from your chats go into a private Lark calendar, and colleagues' leave is noted. Sessions that only wait can be put away to free memory. New users start in the app with one press.",
		"0.23.0": "What cannot go on without you now comes down from the top of the screen. You can go on leave and name who decides meanwhile. It works without Lark too. The app and Shikigami keep themselves up to date.",
	},
}

var updateZh = Update{
	Title: "更新", Auto: "自动更新", AutoSub: "App、式神和工具页里装的工具有新版就自己装好，会避开正在写稿和发消息的时候。",
	App: "App", Latest: "已是最新", Renewing: "正在更新",
	IsOut: func(v string) string { return "有新版 " + v }, Waits: func(v string) string { return "新版 " + v + " 已装好，重新打开后生效" },
	Stuck:     "自动更新没成功，点「检查更新」再试一次",
	LastCheck: "上次检查", Never: "还没查过", Failed: "刚才没更新成功，看看网络，再试一次。",
	Check: "检查更新", Checking: "正在检查和更新…",
	Ready: func(v string) string { return "新版 " + v + " 已装好" }, Found: func(v string) string { return "有新版 " + v }, Updated: func(v string) string { return "已更新到 " + v },
	Restart: "重新打开", Do: "更新", Close: "关闭",
	Brew: "换过去", BrewSub: "这台 Mac 装了 Homebrew，可以改由它更新式神和 App。设置和接管范围不变，值班会重启一次。", Brewing: "正在换到 Homebrew…", BrewFailed: "没换成，什么都没变，还是照原来的方式更新。可以再试一次。",
	News: map[string]string{
		"next":   "新增匿名统计：每台电脑每天最多报一次版本、系统和连了哪几种聊天软件，不含账号和聊天内容。在总览里点了「知道了」，24 小时后才开始；点旁边的「不参加」或者在设置里关掉，就什么都不发。代写回复可以用你自己的 Skill 决定口吻，在设置里选 AI 的下面选。侧栏重新排过，⌘1 到 ⌘9 跟着新顺序变了。哪个聊天软件读不到，右键菜单栏图标就能看到，点一下去重新登录。",
		"0.26.0": "没有飞书，现在也能看日报、设自己的休假、记谁负责什么。Slack 可以直接在 App 里连接，钉钉的群也能逐个接管。值班答不了的，不再替你回「我确认一下」，会先告诉你，你定了再回对方。",
		"0.25.0": "新的「工具」页列出你的 AI 还能多会些什么，比如用你自己的 Chrome 办事、操作手机、查邮件。装之前说清会装什么、能看到什么，装好了告诉你还差哪一步，不要了也能在这里卸载。也可以改由 Homebrew 更新式神和 App。",
		"0.24.0": "休假前会写好交接单，你看过、点发送才发出去。聊天里定下的会自动记进飞书日历，只有你看得到。同事说了哪天休假也会记下来。只在等消息的会话可以收起，省内存。新用户装好 App 点一下就能开始。",
		"0.23.0": "要你定的事会从屏幕顶上展开。休假时可以指定谁替你定，回来能看到都定了什么。不用飞书也能用了。App 和式神以后自己保持最新。",
	},
}

var updateJa = Update{
	Title: "アップデート", Auto: "自動アップデート", AutoSub: "アプリ、式神、「ツール」で入れたものの新しい版を自動で入れます。返信の作成中や送信中は避けます。",
	App: "アプリ", Latest: "最新です", Renewing: "更新しています",
	IsOut: func(v string) string { return v + " が出ています" }, Waits: func(v string) string {
		return v + " をインストール済み。開き直すと切り替わります"
	},
	Stuck:     "自動で更新できませんでした。「今すぐ確認」でもう一度試せます",
	LastCheck: "前回の確認", Never: "まだ確認していません", Failed: "更新できませんでした。ネットワークを確かめて、もう一度お試しください。",
	Check: "今すぐ確認", Checking: "確認して更新しています…",
	Ready: func(v string) string { return v + " インストール済み" }, Found: func(v string) string { return v + " が出ています" }, Updated: func(v string) string { return v + " に更新しました" },
	Restart: "開き直す", Do: "アップデート", Close: "閉じる",
	Brew: "切り替える", BrewSub: "この Mac には Homebrew があります。式神とアプリの更新を任せられます。設定と対応範囲はそのままで、当番が一度だけ再起動します。", Brewing: "Homebrew に切り替えています…", BrewFailed: "切り替えられませんでした。何も変わっておらず、更新は今までどおりです。もう一度試せます。",
	News: map[string]string{
		"next":   "匿名の集計が加わりました。1 日 1 回まで、バージョン、OS、接続しているチャットアプリの種類を送ります。アカウントやチャットの内容は含みません。ホームで「わかりました」を押して 24 時間後に始まり、隣の「参加しない」か設定でいつでもやめられます。返信の下書きの口調を自分の Skill で決められます。設定の AI の下で選んでください。ページの並びが変わり、⌘1〜⌘9 も新しい順になりました。読めないチャットアプリはメニューバーのアイコンの右クリックで分かり、そこからログインし直せます。",
		"0.26.0": "Lark がなくても、日報、自分の休暇、担当の記録が使えます。Slack はアプリから接続でき、DingTalk のグループにも対応します。当番が答えられないときは「確認します」と返さず、先にあなたへ知らせます。",
		"0.25.0": "新しい「ツール」ページで、AI にできることを増やせます。いつもの Chrome、スマホ、メールなどです。何が入り、何が見えるかを先に示し、足りない手順も伝えます。不要になればここで削除できます。式神とアプリの更新は Homebrew にも任せられます。",
		"0.24.0": "休暇前に引き継ぎメモを用意し、確認して送信を押すまで送りません。チャットで決まった予定は自分だけの Lark カレンダーに入ります。同僚の休暇も記録します。メッセージ待ちのセッションは閉じてメモリを空けられます。初めての方はアプリから始められます。",
		"0.23.0": "あなたの判断が要ることは画面の上端に出ます。休暇中に代わりに決める人を指定できます。Lark がなくても使えます。アプリと式神は自動で最新に保たれます。",
	},
}

var updateEs = Update{
	Title: "Actualizaciones", Auto: "Actualizar automáticamente", AutoSub: "Las versiones nuevas de la app, de Shikigami y de lo que instalaste en Herramientas se instalan solas, cuando no se está escribiendo ni enviando nada.",
	App: "App", Latest: "al día", Renewing: "actualizándose",
	IsOut: func(v string) string { return "ya salió la " + v }, Waits: func(v string) string { return "la " + v + " está instalada y empieza al reabrir la app" },
	Stuck:     "no se pudo actualizar solo; Buscar ahora lo intenta otra vez",
	LastCheck: "Última búsqueda", Never: "Todavía ninguna", Failed: "El último intento falló. Revisa la red e inténtalo de nuevo.",
	Check: "Buscar ahora", Checking: "Buscando y actualizando…",
	Ready: func(v string) string { return "La " + v + " está instalada" }, Found: func(v string) string { return "Ya salió la " + v }, Updated: func(v string) string { return "Actualizada a la " + v },
	Restart: "Reabrir", Do: "Actualizar", Close: "Cerrar",
	Brew: "Cambiar", BrewSub: "Este Mac tiene Homebrew, que puede mantener al día Shikigami y la app. Los ajustes y los chats cubiertos no cambian; la guardia se reinicia una vez.", Brewing: "Cambiando a Homebrew…", BrewFailed: "No se pudo cambiar. Todo sigue igual y las actualizaciones continúan como antes. Puedes intentarlo otra vez.",
	News: map[string]string{
		"next":   "Novedad: un recuento anónimo. Como mucho una vez al día, Shikigami informa de sus versiones, el sistema y qué tipos de app de chat están conectados, sin cuentas ni nada de tus chats. Empieza 24 horas después de «Entendido» en el Resumen; «No participar», al lado, o los Ajustes lo desactivan. Los borradores pueden tomar su voz de una Skill tuya: elígela en Ajustes, debajo de la IA. Las páginas tienen un orden nuevo y ⌘1 a ⌘9 lo siguen. El icono de la barra de menús dice qué app de chat no se puede leer y te lleva a entrar otra vez.",
		"0.26.0": "Ahora funciona más sin Lark: el informe diario, tus vacaciones y quién lleva qué. Slack se conecta aquí en la app y se pueden cubrir grupos de DingTalk. Si la guardia no sabe responder, no escribe nada y te avisa a ti.",
		"0.25.0": "La nueva página Herramientas muestra qué más puede aprender tu IA, como usar tu Chrome, tu móvil o tu correo. Dice qué se instala, qué puede ver y qué paso falta, y también lo desinstala. Homebrew puede mantener al día Shikigami y la app.",
		"0.24.0": "Antes de unas vacaciones tienes una nota de traspaso que revisas y envías tú. Las reuniones de tus chats van a un calendario privado de Lark, y se anotan las ausencias de colegas. Las sesiones que solo esperan se pueden cerrar para liberar memoria. Quien empieza lo hace desde la app.",
		"0.23.0": "Lo que no puede seguir sin ti baja desde el borde superior de la pantalla. En vacaciones puedes indicar quién decide por ti. También funciona sin Lark. La app y Shikigami se mantienen al día por su cuenta.",
	},
}
