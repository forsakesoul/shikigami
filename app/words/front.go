package words

import "fmt"

// Front is what the page of the front desk says: strangers ask in a group, an
// AI drafts, and the user sends.
type Front struct {
	Name, Bot, RowOff, RowOn, Connect string
	Waits                             func(n int) string
	Note, NoteSub                     string
	Pause, PauseSub                   string
	Cap, CapSub                       string
	Used                              func(n, of int) string
	Groups, GroupsSub, NoGroups       string
	OnlyAsked                         string
	Waiting, Nothing, Over            string
	More, Drafting, Write             string
	Send, Again, Done, Back           string
	Sending, Sent, TakenBack, Unsure  string
	Why, Troubles                     map[string]string
	Missed                            string
	Level, LevelSub                   string
	Levels                            map[string]string
	Files, FilesSub, AddFile, Remove  string
	Gone, PickFile                    string
	Repo, RepoSub, Save               string
	Basis                             func(of string) string
	Auto                              string
	Cases, CasesSub                   string
	Open                              string
	Add                               func(n int) string
	Known                             func(title string) string
	NotLooked, NotOpened, Skip        string
	OnWeb, OnWebSub, See              string
	Case                              map[string]string
	Fixed                             func(tag string) string
	Told                              string
	Direct, DirectSub                 string
	Fixer, FixerSub, NoFixer          string
}

var frontZh = Front{
	Name: "群前台", Bot: "Telegram 群机器人", RowOff: "没有连接。让你自己的机器人进群，有人找它就写草稿，由你来发", RowOn: "已连接，现在没有等你看的问题", Connect: "连接",
	Waits: func(n int) string { return fmt.Sprintf("%d 个问题等你看", n) },
	Note:  "群里有人 @机器人或回复它，AI 就写一份草稿。默认由你点发送才会发到群里。", NoteSub: "其他消息收到就丢掉，不保存，也不给 AI。AI 只看得到问题和你给的资料，没有工具，也看不到其他文件。还没有用真实的群试过。",
	Pause: "写草稿", PauseSub: "关掉以后，新问题照样会收进来，但不交给 AI", Cap: "每天最多写", CapSub: "到了上限就停，并通知你",
	Used:   func(n, of int) string { return fmt.Sprintf("今天写了 %d 份，上限 %d 份", n, of) },
	Groups: "群", GroupsSub: "机器人可能被别人拉进其他群，只有选中的群才写草稿。", NoGroups: "机器人还不在任何群里。", OnlyAsked: "机器人不是管理员，这里只收得到回复和命令，收不到 @",
	Waiting: "等你看的", Nothing: "现在没有等你看的问题。", Over: "已处理",
	More: "前面还有更多，请到群里看", Drafting: "正在写草稿…", Write: "回复", Send: "发送", Again: "重新写", Done: "不用回", Back: "撤回",
	Sending: "正在发送…", Sent: "已发到群里", TakenBack: "已撤回", Unsure: "不确定发出去了没有，请先到群里看一眼",
	Why:      map[string]string{"quiet": "看起来不用回", "owner": "要你自己来答，没有写草稿", "checks": "草稿没通过检查，请自己写", "run": "草稿没写出来，请自己写", "send": "没有发出去，可以再试一次", "person": "这个人一小时内问了很多次，草稿晚点再写", "group": "这个群一小时内的草稿写满了，晚点再写", "day": "今天的草稿写满了，明天再写"},
	Troubles: map[string]string{"key": "Telegram 不再接受这个机器人的 token，请重新连接。", "taken": "有别的程序在收这个机器人的消息。请停掉它，或者新建一个机器人。", "line": "连不上 Telegram，正在重试。", "slow": "Telegram 要求等一会儿，之后会自动继续。"},
	Missed:   "有超过一天没有接收消息，而 Telegram 只保留 24 小时。更早的请到群里看。",
	Level:    "哪些直接发", LevelSub: "退款、付费、激活码、账号和封禁，不管选哪档都等你点", Levels: map[string]string{"me": "先给我看", "common": "常见的直接回", "all": "都直接回"},
	Files: "资料", FilesSub: "AI 照这些回答。里面写的都可能被说给群里的人听，别放不能公开的内容。选「常见的直接回」时，只有答案全部出自资料或仓库文档才直接发。", AddFile: "添加文件", Remove: "移除", Gone: "读不到，可能移走了或太大", PickFile: "选 .md 或 .txt，每个最大 100 KB，最多 5 个",
	Repo: "GitHub 公开仓库", RepoSub: "AI 会查它的文档和已有 issue。不登录，只读公开内容。搜索用的几个词会发给 GitHub", Save: "保存",
	Basis: func(of string) string { return "出自：" + of }, Auto: "自动发出",
	Cases: "可以报的问题", CasesSub: "会用你的 GitHub 账号公开发出，写明来自群里、由 AI 整理。第一行是标题。发之前看一眼有没有私人信息。", Open: "开 issue", Add: func(n int) string { return fmt.Sprintf("补充到 #%d", n) }, Known: func(title string) string { return "已有同样的问题：" + title },
	NotLooked: "没能查到有没有重复的，请自己看一眼", NotOpened: "没有发出去，可以再试一次", Skip: "不报", OnWeb: "在网页上写", OnWebSub: "这台电脑没有用 gh 登录 GitHub。在网页上提交的，修好后不会自动回群", See: "查看",
	Case: map[string]string{"opening": "正在发…", "unsure": "不确定发出去了没有，请先到 GitHub 上看一眼", "open": "已报，等修好", "closed": "已关闭，没有修"}, Fixed: func(tag string) string { return "修好了，在 " + tag + " 里" }, Told: "已告诉负责修的会话",
	Direct: "直接开 issue", DirectSub: "查过没有重复就直接开，有重复就直接补充。每天最多 5 条，超出的等你点。消息里提到的其他人的名字认不出来，打开前先看几条草稿", Fixer: "谁来修", FixerSub: "报上去以后把链接发给这个会话。发版后，前台到原消息下面告诉对方", NoFixer: "不通知会话",
}

var frontEn = Front{
	Name: "Group front desk", Bot: "Telegram group bot", RowOff: "Not connected. Your own bot joins a group and drafts replies to those who ask it. You send them", RowOn: "Connected, no question waits for you", Connect: "Connect",
	Waits: func(n int) string { return several(n, "question") + " waiting for you" },
	Note:  "When somebody mentions the bot or answers it, the AI writes a draft. Unless you choose otherwise below, it goes to the group only when you press Send.", NoteSub: "Other messages are dropped at once: not kept, and not given to the AI. The AI sees only the question and the material you give it. It has no tools and cannot see other files. Not tried in a real group yet.",
	Pause: "Write drafts", PauseSub: "When off, new questions still come in, but the AI does not get them", Cap: "Drafts a day", CapSub: "At the limit it stops and tells you",
	Used:   func(n, of int) string { return fmt.Sprintf("%d of %d written today", n, of) },
	Groups: "Groups", GroupsSub: "Others can add the bot to groups too. Drafts are written only for those you choose.", NoGroups: "The bot is not in any group yet.", OnlyAsked: "The bot is no admin here: it gets answers and commands, but no mentions",
	Waiting: "Waiting for you", Nothing: "No question waits for you now.", Over: "Dealt with",
	More: "There is more before this. Please look in the group", Drafting: "Writing a draft…", Write: "Reply", Send: "Send", Again: "Draft again", Done: "No reply", Back: "Take back",
	Sending: "Sending…", Sent: "Sent to the group", TakenBack: "Taken back", Unsure: "It may have gone out. Please look in the group first",
	Why:      map[string]string{"quiet": "Seems to need no reply", "owner": "Only you can answer this, so there is no draft", "checks": "The draft failed the checks, please write it yourself", "run": "No draft came back, please write it yourself", "send": "It was not sent. You can try again", "person": "This person asked a lot within an hour. The draft comes later", "group": "This group had its drafts for the hour. This one comes later", "day": "Today's drafts are used up. This one comes tomorrow"},
	Troubles: map[string]string{"key": "Telegram no longer accepts the bot's token. Please connect it again.", "taken": "Another program receives this bot's messages. Stop it, or make a new bot.", "line": "Telegram cannot be reached. Trying again.", "slow": "Telegram asked to wait. It goes on by itself."},
	Missed:   "Nobody listened for more than a day, and Telegram keeps messages for 24 hours only. Look in the group for what came before that.",
	Level:    "What goes out by itself", LevelSub: "Refunds, payment, activation codes, accounts and bans always wait for you", Levels: map[string]string{"me": "Show me first", "common": "Send common answers", "all": "Send everything"},
	Files: "Material", FilesSub: "The AI answers from these. Anything in them may be told to people in the group, so leave out what is not public. “Send common answers” sends only what rests wholly on your material or the repository's documents.", AddFile: "Add a file", Remove: "Remove", Gone: "Cannot be read. It was moved or is too big", PickFile: "A .md or .txt file of at most 100 KB, up to 5",
	Repo: "Public GitHub repository", RepoSub: "The AI looks in its documents and issues. It reads without signing in, only what is public. A few search words go to GitHub", Save: "Save",
	Basis: func(of string) string { return "From: " + of }, Auto: "Sent by itself",
	Cases: "Problems to report", CasesSub: "They are published under your GitHub account and say that they come from a group and were written up by an AI. The first line is the title. Check for anything private first.", Open: "Open issue", Add: func(n int) string { return fmt.Sprintf("Add to #%d", n) }, Known: func(title string) string { return "Already reported: " + title },
	NotLooked: "It could not be checked whether this is reported already. Please look yourself", NotOpened: "It was not published. You can try again", Skip: "Do not report", OnWeb: "Write it on the web", OnWebSub: "GitHub's gh is not signed in on this computer. For what you submit on the web, nobody is told in the group when it is fixed", See: "View",
	Case: map[string]string{"opening": "Publishing…", "unsure": "It may have been published. Please look on GitHub first", "open": "Reported, not fixed yet", "closed": "Closed without a fix"}, Fixed: func(tag string) string { return "Fixed in " + tag }, Told: "the repairing session knows",
	Direct: "Open issues by itself", DirectSub: "Once it has checked for duplicates, it opens an issue or adds to the one that is there. At most 5 a day, the rest waits for you. It does not recognise the names of other people in a message, so read a few drafts before you turn this on", Fixer: "Who repairs", FixerSub: "This session gets the link once a problem is reported. After the release, the front desk answers under the original message", NoFixer: "No session",
}

var frontJa = Front{
	Name: "グループ受付", Bot: "Telegram グループボット", RowOff: "未接続です。自分のボットをグループに入れ、質問に下書きを作ります。送信は自分で行います", RowOn: "接続済み。確認待ちの質問はありません", Connect: "接続",
	Waits: func(n int) string { return fmt.Sprintf("確認待ちの質問が %d 件", n) },
	Note:  "ボットへのメンションや返信があると、AI が下書きを作ります。下で変えないかぎり、送信を押したときだけグループに届きます。", NoteSub: "ほかのメッセージは届いた時点で捨て、保存も AI への受け渡しもしません。AI に見えるのは質問と渡した資料だけで、ツールは使えず、ほかのファイルも見えません。実際のグループでは未検証です。",
	Pause: "下書きを作る", PauseSub: "オフの間も質問は届きますが、AI には渡しません", Cap: "1 日の上限", CapSub: "上限に達すると止まり、お知らせします",
	Used:   func(n, of int) string { return fmt.Sprintf("今日は %d 件作成、上限 %d 件", n, of) },
	Groups: "グループ", GroupsSub: "ほかの人がボットを別のグループに入れることもあります。下書きを作るのは選んだグループだけです。", NoGroups: "ボットはまだどのグループにも入っていません。", OnlyAsked: "ボットが管理者ではないため、返信とコマンドだけが届き、メンションは届きません",
	Waiting: "確認待ち", Nothing: "確認待ちの質問はありません。", Over: "対応済み",
	More: "これより前にもメッセージがあります。グループで確認してください", Drafting: "下書きを作成中…", Write: "返信", Send: "送信", Again: "書き直す", Done: "返信しない", Back: "取り消す",
	Sending: "送信中…", Sent: "グループに送信しました", TakenBack: "取り消しました", Unsure: "送信できたか分かりません。先にグループを確認してください",
	Why:      map[string]string{"quiet": "返信は不要のようです", "owner": "本人しか答えられないため、下書きはありません", "checks": "下書きが確認を通りませんでした。自分で書いてください", "run": "下書きができませんでした。自分で書いてください", "send": "送信できませんでした。もう一度試せます", "person": "この人の質問が 1 時間に集中しています。下書きは後で作ります", "group": "このグループの 1 時間分の上限に達しました。後で作ります", "day": "今日の上限に達しました。明日作ります"},
	Troubles: map[string]string{"key": "Telegram がボットのトークンを受け付けなくなりました。もう一度接続してください。", "taken": "別のプログラムがこのボットのメッセージを受信しています。それを止めるか、新しいボットを作ってください。", "line": "Telegram につながりません。再試行しています。", "slow": "Telegram から待つよう求められました。自動で再開します。"},
	Missed:   "1 日以上受信していませんでした。Telegram は 24 時間しか保管しないため、それより前はグループで確認してください。",
	Level:    "自動で送るもの", LevelSub: "返金、支払い、アクティベーションコード、アカウント、凍結は、どれを選んでも確認を待ちます", Levels: map[string]string{"me": "先に見せる", "common": "よくある質問は送る", "all": "すべて送る"},
	Files: "資料", FilesSub: "AI はこの内容をもとに答えます。書かれていることはグループの人に伝わる可能性があるため、公開できない内容は入れないでください。「よくある質問は送る」で自動送信するのは、答えがすべて資料かリポジトリの文書にあるときだけです。", AddFile: "ファイルを追加", Remove: "外す", Gone: "読み取れません。移動したか、大きすぎます", PickFile: "100 KB までの .md か .txt、5 個まで",
	Repo: "GitHub の公開リポジトリ", RepoSub: "AI が文書と既存の issue を調べます。ログインせず、公開内容だけを読みます。検索語は GitHub に送られます", Save: "保存する",
	Basis: func(of string) string { return "出典: " + of }, Auto: "自動送信",
	Cases: "報告できる問題", CasesSub: "自分の GitHub アカウントで公開され、グループからの報告を AI がまとめたものと書かれます。1 行目がタイトルです。先に個人的な内容がないか確認してください。", Open: "issue を作る", Add: func(n int) string { return fmt.Sprintf("#%d に追記", n) }, Known: func(title string) string { return "報告済みの問題: " + title },
	NotLooked: "報告済みかどうか確認できませんでした。自分で確認してください", NotOpened: "公開できませんでした。もう一度試せます", Skip: "報告しない", OnWeb: "ウェブで書く", OnWebSub: "このコンピュータの gh は GitHub にログインしていません。ウェブで送ったものは、直ってもグループに自動で知らせません", See: "見る",
	Case: map[string]string{"opening": "公開中…", "unsure": "公開できたか分かりません。先に GitHub を確認してください", "open": "報告済み、修正待ち", "closed": "修正せずに終了"}, Fixed: func(tag string) string { return tag + " で修正済み" }, Told: "修正担当のセッションに連絡済み",
	Direct: "issue を自動で作る", DirectSub: "重複を確認してから、新しく作るか既存のものに追記します。1 日 5 件までで、残りは確認を待ちます。メッセージに出てくるほかの人の名前は見分けられないので、オンにする前に下書きをいくつか確認してください", Fixer: "修正の担当", FixerSub: "報告するとこのセッションにリンクを送ります。リリース後、受付が元のメッセージに返信して知らせます", NoFixer: "知らせない",
}

var frontEs = Front{
	Name: "Recepción de grupos", Bot: "Bot de grupo de Telegram", RowOff: "Sin conectar. Tu propio bot entra en un grupo y escribe borradores para quien le pregunta. Los envías tú", RowOn: "Conectado, ninguna pregunta te espera", Connect: "Conectar",
	Waits: func(n int) string { return several(n, "pregunta") + " por revisar" },
	Note:  "Cuando alguien menciona al bot o le responde, la IA escribe un borrador. Salvo que elijas otra cosa abajo, solo llega al grupo cuando pulsas Enviar.", NoteSub: "Los demás mensajes se descartan al llegar: no se guardan ni pasan a la IA. La IA solo ve la pregunta y el material que le das: no tiene herramientas ni ve otros archivos. Aún no se ha probado en un grupo real.",
	Pause: "Escribir borradores", PauseSub: "Si lo apagas, las preguntas siguen llegando, pero la IA no las recibe", Cap: "Borradores al día", CapSub: "Al llegar al límite se detiene y te avisa",
	Used:   func(n, of int) string { return fmt.Sprintf("Hoy: %d de %d", n, of) },
	Groups: "Grupos", GroupsSub: "Otros también pueden añadir el bot a sus grupos. Solo hay borradores para los que elijas.", NoGroups: "El bot aún no está en ningún grupo.", OnlyAsked: "El bot no es administrador aquí: recibe respuestas y órdenes, pero no menciones",
	Waiting: "Te esperan", Nothing: "Ninguna pregunta te espera ahora.", Over: "Resueltas",
	More: "Hay más antes de esto. Míralo en el grupo", Drafting: "Escribiendo un borrador…", Write: "Respuesta", Send: "Enviar", Again: "Otro borrador", Done: "Sin respuesta", Back: "Retirar",
	Sending: "Enviando…", Sent: "Enviado al grupo", TakenBack: "Retirado", Unsure: "Puede que haya salido. Míralo antes en el grupo",
	Why:      map[string]string{"quiet": "Parece que no hace falta responder", "owner": "Solo tú puedes responder, así que no hay borrador", "checks": "El borrador no pasó las comprobaciones, escríbelo tú", "run": "No llegó ningún borrador, escríbelo tú", "send": "No se envió. Puedes probar otra vez", "person": "Esta persona preguntó mucho en una hora. El borrador llegará más tarde", "group": "Este grupo agotó sus borradores de la hora. Llegará más tarde", "day": "Se agotaron los borradores de hoy. Llegará mañana"},
	Troubles: map[string]string{"key": "Telegram ya no acepta el token del bot. Conéctalo de nuevo.", "taken": "Otro programa recibe los mensajes de este bot. Detenlo o crea un bot nuevo.", "line": "No se puede llegar a Telegram. Se intenta otra vez.", "slow": "Telegram pide esperar. Sigue por sí sola."},
	Missed:   "Nadie escuchó durante más de un día y Telegram solo guarda los mensajes 24 horas. Mira en el grupo lo anterior.",
	Level:    "Qué sale por sí solo", LevelSub: "Reembolsos, pagos, códigos de activación, cuentas y bloqueos siempre te esperan", Levels: map[string]string{"me": "Enséñame antes", "common": "Enviar lo habitual", "all": "Enviar todo"},
	Files: "Material", FilesSub: "La IA responde a partir de esto. Lo que contenga puede llegar a la gente del grupo, así que no pongas nada que no sea público. «Enviar lo habitual» solo envía lo que sale por completo de tu material o de los documentos del repositorio.", AddFile: "Añadir archivo", Remove: "Quitar", Gone: "No se puede leer. Se movió o es demasiado grande", PickFile: "Un archivo .md o .txt de 100 KB como máximo, hasta 5",
	Repo: "Repositorio público de GitHub", RepoSub: "La IA mira sus documentos e issues. Lee sin iniciar sesión, solo lo público. Unas palabras de búsqueda van a GitHub", Save: "Guardar",
	Basis: func(of string) string { return "De: " + of }, Auto: "Enviado por sí solo",
	Cases: "Problemas por informar", CasesSub: "Se publican con tu cuenta de GitHub e indican que vienen de un grupo y los redactó una IA. La primera línea es el título. Mira antes que no haya nada privado.", Open: "Abrir issue", Add: func(n int) string { return fmt.Sprintf("Añadir a #%d", n) }, Known: func(title string) string { return "Ya informado: " + title },
	NotLooked: "No se pudo comprobar si ya está informado. Míralo tú", NotOpened: "No se publicó. Puedes probar otra vez", Skip: "No informar", OnWeb: "Escribirlo en la web", OnWebSub: "gh no tiene la sesión de GitHub iniciada en este ordenador. De lo que envíes en la web no se avisa en el grupo cuando se arregle", See: "Ver",
	Case: map[string]string{"opening": "Publicando…", "unsure": "Puede que se haya publicado. Míralo antes en GitHub", "open": "Informado, sin arreglar aún", "closed": "Cerrado sin arreglo"}, Fixed: func(tag string) string { return "Arreglado en " + tag }, Told: "la sesión que repara ya lo sabe",
	Direct: "Abrir issues por sí sola", DirectSub: "Tras comprobar duplicados, abre un issue o añade al que existe. Como máximo 5 al día; el resto te espera. No reconoce los nombres de otras personas en un mensaje, así que lee algunos borradores antes de activarlo", Fixer: "Quién repara", FixerSub: "Esta sesión recibe el enlace al informar de un problema. Tras publicar la versión, la recepción responde bajo el mensaje original", NoFixer: "Ninguna sesión",
}
