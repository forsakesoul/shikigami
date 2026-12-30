package words

// First is the first use: from an app that was just opened to being on call.
type First struct {
	Title, Sub                              string
	Service, ServiceGet, ServiceHere        string
	Skill, SkillSub, Quiet, QuietSub        string
	Anytime, Start, Starting, Fetching      string
	Failed, FailedSub, Details              string
	Steps                                   [5]string
	Which, WhichSub, Browser, Install       string
	Risk, RiskYes                           string
	AI, AISub, AISafe                       string
	Chats, ChatsSub, Drafts, Live, DraftSub string
	Done, DoneTrial, DoneLive, DoneNone     string
	Speak, SpeakSub, Asleep, AsleepSub      string
	Icon, IconSub, Here, HereSub            string
	Back, Next, Skip, Later, Finish, Open   string
	// AskTrial is said of a chat that is taken on while only drafts are written.
	AskTrial string
}

var firstZh = First{
	Title: "你走开的时候，式神替你回消息", Sub: "用你自己的账号回。你一说话，它就让开。",
	Service: "值班服务", ServiceGet: "从 GitHub 下载，核对后放到 ~/.local/bin。登录后在后台运行，关掉窗口也照常。系统提示后台运行时，它叫 shikigami", ServiceHere: "命令行已经装好。点「开始」后在后台运行，关掉窗口也照常。系统提示后台运行时，它叫 shikigami",
	Skill: "给 AI 的使用说明", SkillSub: "这台 Mac 上有 Claude Code、Codex 或 Pi 才放，之后可以直接让它们用式神",
	Quiet: "选好对话之前，谁都不回", QuietSub: "聊天记录和设置只存在这台 Mac 上。写回复时，相关的消息会交给你选的 AI",
	Anytime: "随时可以停下，下次接着来", Start: "开始", Starting: "正在准备…", Fetching: "正在下载，要一两分钟",
	Failed: "没有装好", FailedSub: "多半是网络断了，或者连不上 GitHub。可以直接再点一次「开始」。", Details: "复制错误详情",
	Steps: [5]string{"推荐安装", "聊天软件", "选 AI", "选对话", "开始值班"},
	Which: "你用什么聊天", WhichSub: "先连一个就能开始，以后在设置里随时能再加。连上以后也不会马上回消息，后面还要你选对话。",
	Browser: "飞书的安装和登录在「终端」里进行，照提示在浏览器里点两次同意，完成后回到这里点「连接」。有的公司要管理员批准新应用。", Install: "安装并登录",
	Risk:    "微信要另装 wechat-use 和一个专用微信，还要用 Telegram 申请激活码，人工审核 1 到 24 小时，只支持 Apple 芯片的 Mac。这不是腾讯的工具，专用微信会被重新签名。据媒体报道，微信 12 月 3 日公告把自动回复和账号多开列为外挂，代答和专用微信都算，账号可能被处置，重要的号别用。只写草稿、自己发，风险会小一些，但还在。后果要自己承担。",
	RiskYes: "我知道有风险，用自己的账号试",
	AI:      "谁来写回复", AISub: "用你已有的 AI，额度算在你自己的账号上。以后可以在设置里换。", AISafe: "写回复时，AI 只拿到这个对话里要用的内容，用不了你的文件、终端和网络。",
	Chats: "先交给它哪几个对话", ChatsSub: "没选的照旧，只有你自己回。随时能加能减。",
	Drafts: "先试写", Live: "直接替我回", DraftSub: "试写时只写草稿给你看，不会发出去。看着满意了再打开。",
	Done: "都准备好了", DoneTrial: "正在试写，草稿会出现在总览里。", DoneLive: "已经在值班，会用你的账号回复。", DoneNone: "还没有选对话，现在谁都不回。到「对话」里打开就行。",
	Speak: "想自己回就直接说话", SpeakSub: "你在对话里说一句，式神让开五分钟。点「暂停」就一直归你",
	Asleep: "Mac 睡着时不值班", AsleepSub: "合上盖子或断网就停，醒来后接着看",
	Icon: "图标在屏幕右上角", IconSub: "在那里全部暂停，或者打开这个窗口",
	Here: "人不在 Mac 前时收不到提醒", HereSub: "要你定的事会留着等你回来。连上飞书后，离开时会发到飞书",
	Back: "上一步", Next: "下一步", Skip: "先跳过", Later: "以后再说", Finish: "完成", Open: "打开总览",
	AskTrial: "现在是试写：新消息来了只写草稿给你看，不会发出去。",
}

var firstEn = First{
	Title: "Shikigami answers while you are away", Sub: "From your own account. It steps aside as soon as you write.",
	Service: "The on-call service", ServiceGet: "Downloaded from GitHub, checked, and put into ~/.local/bin. It runs in the background after you log in, also with this window closed. macOS calls it shikigami when it tells you about it", ServiceHere: "The command is installed. After Start it runs in the background, also with this window closed. macOS calls it shikigami when it tells you about it",
	Skill: "Instructions for your AI", SkillSub: "Only if Claude Code, Codex or Pi is on this Mac. You can then ask them to use Shikigami",
	Quiet: "Nobody gets a reply before you choose chats", QuietSub: "Chats and settings stay on this Mac. To write a reply, the messages it needs go to the AI you choose",
	Anytime: "Stop at any time and go on later", Start: "Start", Starting: "Getting ready…", Fetching: "Downloading, this takes a minute or two",
	Failed: "It was not installed", FailedSub: "Most likely the network broke off, or GitHub cannot be reached. Just press Start again.", Details: "Copy the error",
	Steps: [5]string{"Extras", "Chat app", "AI", "Chats", "On call"},
	Which: "Where do you chat?", WhichSub: "One is enough to begin, and you can add more in the settings. Nothing is answered yet once it is connected: you choose the chats two steps on.",
	Browser: "Lark is set up in Terminal. Follow the steps there and agree twice in the browser, then come back here and press Connect. In some companies an admin has to approve a new app.", Install: "Install and sign in",
	Risk:    "WeChat needs wechat-use, a second WeChat of its own, and an activation code that you ask for in Telegram and a person approves within 1 to 24 hours. It works only on Macs with Apple silicon. This is not a Tencent tool, and the second WeChat is signed anew. According to press reports, WeChat announced on December 3 that automatic replies and running several WeChats count as banned tools. Both apply here, so the account may be penalised: do not use one that matters to you. Sending the drafts yourself lowers the risk but does not remove it. You bear it.",
	RiskYes: "I know the risk and try it with my own account",
	AI:      "Who writes the replies?", AISub: "An AI you already have, on your own allowance there. You can change it in the settings.", AISafe: "To write a reply, the AI gets only what it needs from that chat. It cannot use your files, terminal or network.",
	Chats: "Which chats does it take first?", ChatsSub: "The others stay as they are, and only you answer them. Add or remove some at any time.",
	Drafts: "Drafts first", Live: "Answer for me", DraftSub: "With drafts first, it only shows you what it would write and sends nothing. Switch it on once you like them.",
	Done: "Everything is ready", DoneTrial: "It writes drafts now. They show in the overview.", DoneLive: "It is on call and answers from your account.", DoneNone: "No chat is chosen yet, so nobody gets a reply. Switch some on under Chats.",
	Speak: "To answer yourself, just write", SpeakSub: "After a word of yours in a chat, Shikigami stays out of it for five minutes. Pause keeps it yours",
	Asleep: "Off call while the Mac sleeps", AsleepSub: "It stops with the lid closed or no network, and catches up afterwards",
	Icon: "The icon is at the top right of the screen", IconSub: "Pause everything there, or open this window",
	Here: "No reminders away from this Mac", HereSub: "What needs your decision waits for you. With Lark connected, it reaches you there",
	Back: "Back", Next: "Next", Skip: "Skip", Later: "Later", Finish: "Finish", Open: "Open the overview",
	AskTrial: "You are on trial: for new messages it only shows you a draft and sends nothing.",
}

var firstJa = First{
	Title: "席を外している間、式神が代わりに返信します", Sub: "あなた自身のアカウントで返信します。あなたが書き込むと、すぐに手を引きます。",
	Service: "当番サービス", ServiceGet: "GitHub からダウンロードし、確認してから ~/.local/bin に入れます。ログイン後はバックグラウンドで動き、ウィンドウを閉じても続きます。macOS の通知では shikigami と表示されます", ServiceHere: "コマンドはインストール済みです。「始める」を押すとバックグラウンドで動き、ウィンドウを閉じても続きます。macOS の通知では shikigami と表示されます",
	Skill: "AI 向けの説明書", SkillSub: "この Mac に Claude Code、Codex、Pi がある場合だけ入れます。その後は直接、式神を使うよう頼めます",
	Quiet: "チャットを選ぶまで、だれにも返信しません", QuietSub: "チャットと設定はこの Mac にだけ保存します。返信を書くときは、必要なメッセージを選んだ AI に渡します",
	Anytime: "いつでも中断して、続きから再開できます", Start: "始める", Starting: "準備しています…", Fetching: "ダウンロード中です。1、2 分かかります",
	Failed: "インストールできませんでした", FailedSub: "ネットワークが切れたか、GitHub に接続できないようです。もう一度「始める」を押してください。", Details: "エラーをコピー",
	Steps: [5]string{"おすすめ", "チャットアプリ", "AI", "チャット", "当番開始"},
	Which: "どのアプリでチャットしますか？", WhichSub: "1 つ接続すれば始められます。あとから設定で追加できます。接続してもすぐには返信しません。先にチャットを選びます。",
	Browser: "Lark のインストールとログインは「ターミナル」で進めます。案内に従ってブラウザーで 2 回同意したら、ここに戻って「接続」を押してください。会社によっては、新しいアプリに管理者の承認が必要です。", Install: "入れてログイン",
	Risk:    "WeChat には wechat-use と専用の WeChat が別に必要です。Telegram で有効化コードを申請し、人による審査に 1〜24 時間かかります。Apple シリコンの Mac だけで使えます。Tencent のツールではなく、専用の WeChat は署名し直されます。報道によると、WeChat は 12 月 3 日の公告で自動返信と複数起動を不正ツールに挙げました。どちらにも当たるため、アカウントが処分されるおそれがあります。大切なアカウントでは使わないでください。下書きを自分で送れば危険は減りますが、なくなりません。責任は自分で負うことになります。",
	RiskYes: "リスクを理解し、自分のアカウントで試します",
	AI:      "返信を書く AI", AISub: "すでにお使いの AI を使い、利用枠もそちらのものです。あとから設定で変えられます。", AISafe: "返信を書くとき、AI に渡るのはそのチャットの必要な内容だけです。ファイル、ターミナル、ネットワークは使えません。",
	Chats: "最初にどのチャットを任せますか？", ChatsSub: "選ばないチャットは今までどおり、返信するのは自分だけです。いつでも増減できます。",
	Drafts: "まず下書き", Live: "代わりに返信", DraftSub: "「まず下書き」では下書きを見せるだけで、送信しません。納得してから切り替えてください。",
	Done: "準備ができました", DoneTrial: "下書きを始めています。概要に表示されます。", DoneLive: "当番中です。あなたのアカウントで返信します。", DoneNone: "まだチャットを選んでいないため、だれにも返信しません。「チャット」でオンにしてください。",
	Speak: "自分で返すときは、そのまま書くだけ", SpeakSub: "チャットに一言書くと、式神は 5 分間手を引きます。「一時停止」でずっと自分のものになります",
	Asleep: "Mac のスリープ中は当番も休みます", AsleepSub: "ふたを閉じるかネットワークが切れると止まり、復帰後に続きを確認します",
	Icon: "アイコンは画面の右上にあります", IconSub: "そこからすべて一時停止したり、このウィンドウを開いたりできます",
	Here: "Mac から離れると通知は届きません", HereSub: "判断が必要なことは、戻るまで残ります。Lark を接続すると、離席中は Lark に届きます",
	Back: "戻る", Next: "次へ", Skip: "スキップ", Later: "あとで", Finish: "完了", Open: "概要を開く",
	AskTrial: "今は試し書き中です。新着には下書きを見せるだけで、送信しません。",
}

var firstEs = First{
	Title: "Shikigami responde mientras no estás", Sub: "Desde tu propia cuenta. En cuanto escribes tú, se aparta.",
	Service: "El servicio de guardia", ServiceGet: "Se descarga de GitHub, se comprueba y va a ~/.local/bin. Funciona en segundo plano al iniciar sesión, también con esta ventana cerrada. En los avisos de macOS se llama shikigami", ServiceHere: "El comando ya está instalado. Al empezar funciona en segundo plano, también con esta ventana cerrada. En los avisos de macOS se llama shikigami",
	Skill: "Instrucciones para tu IA", SkillSub: "Solo si este Mac tiene Claude Code, Codex o Pi. Después puedes pedirles que usen Shikigami",
	Quiet: "Nadie recibe respuesta hasta que elijas chats", QuietSub: "Los chats y ajustes se quedan en este Mac. Para redactar, los mensajes necesarios van a la IA que elijas",
	Anytime: "Puedes parar y seguir más tarde", Start: "Empezar", Starting: "Preparando…", Fetching: "Descargando, tarda uno o dos minutos",
	Failed: "No se pudo instalar", FailedSub: "Seguramente se cortó la red o no se llega a GitHub. Pulsa Empezar otra vez.", Details: "Copiar el error",
	Steps: [5]string{"Extras", "App de chat", "IA", "Chats", "De guardia"},
	Which: "¿Dónde chateas?", WhichSub: "Con una basta para empezar; las demás se añaden en los ajustes. Al conectarla aún no responde a nadie: antes eliges los chats.",
	Browser: "Lark se instala e inicia sesión en Terminal. Acepta dos veces en el navegador como indica, vuelve aquí y pulsa Conectar. En algunas empresas un administrador debe aprobar la app nueva.", Install: "Instalar y entrar",
	Risk:    "WeChat necesita wechat-use, otro WeChat aparte y un código de activación que se pide en Telegram y una persona aprueba en 1 a 24 horas. Solo funciona en Mac con Apple silicon. No es una herramienta de Tencent y ese WeChat se vuelve a firmar. Según la prensa, WeChat anunció el 3 de diciembre que las respuestas automáticas y tener varios WeChat abiertos cuentan como herramientas prohibidas. Aquí se dan ambas cosas y la cuenta puede recibir una sanción: no uses una que te importe. Enviar tú los borradores reduce el riesgo, pero no lo elimina. El riesgo es tuyo.",
	RiskYes: "Conozco el riesgo y lo pruebo con mi propia cuenta",
	AI:      "¿Quién redacta las respuestas?", AISub: "Una IA que ya tengas, con tu propia cuota. Puedes cambiarla en los ajustes.", AISafe: "Para redactar, la IA recibe solo lo necesario de ese chat. No puede usar tus archivos, la terminal ni la red.",
	Chats: "¿Qué chats le dejas primero?", ChatsSub: "Los demás siguen igual y solo respondes tú. Añade o quita cuando quieras.",
	Drafts: "Primero borradores", Live: "Responder por mí", DraftSub: "Con los borradores solo te enseña lo que escribiría y no envía nada. Actívalo cuando te convenzan.",
	Done: "Todo listo", DoneTrial: "Ya escribe borradores. Aparecen en el resumen.", DoneLive: "Está de guardia y responde desde tu cuenta.", DoneNone: "Aún no has elegido chats, así que nadie recibe respuesta. Activa alguno en Chats.",
	Speak: "Para responder tú, solo escribe", SpeakSub: "Tras un mensaje tuyo, Shikigami deja ese chat cinco minutos. Con Pausar queda en tus manos",
	Asleep: "Con el Mac en reposo no hay guardia", AsleepSub: "Se para con la tapa cerrada o sin red, y al volver se pone al día",
	Icon: "El icono está arriba a la derecha", IconSub: "Páusalo todo desde ahí o abre esta ventana",
	Here: "Lejos de este Mac no llegan avisos", HereSub: "Lo que debes decidir te espera. Con Lark conectado, te llega allí",
	Back: "Atrás", Next: "Siguiente", Skip: "Omitir", Later: "Más tarde", Finish: "Terminar", Open: "Abrir el resumen",
	AskTrial: "Estás en prueba: ante un mensaje nuevo solo te enseña un borrador y no envía nada.",
}
