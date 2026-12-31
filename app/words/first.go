package words

// First is the first use: from an app that was just opened to being on call.
type First struct {
	Title, Sub                         string
	Service, ServiceGet, ServiceHere   string
	Skill, SkillSub, Quiet, QuietSub   string
	Anytime, Start, Starting, Fetching string
	Failed, FailedSub, Details         string
	Steps                              [5]string
	Which, WhichSub, Install           string
	// Needs is what WeChat takes, told before its risk.
	Needs, Risk, RiskYes string
	// Meanwhile and Waits are said while WeChat is being set up and nothing
	// else is connected.
	Meanwhile, Waits, NotYet                string
	AI, AISub, AISafe                       string
	Chats, ChatsSub, Drafts, Live, DraftSub string
	Done, DoneTrial, DoneLive, DoneNone     string
	Speak, SpeakSub, Asleep, AsleepSub      string
	Icon, IconSub                           string
	// Here is where reminders go without Lark.
	Here, HereSub, HereWeChat             string
	Back, Next, Skip, Later, Finish, Open string
	// Try is a first draft for a message that is there, which is only shown.
	Try, TrySub, TryDo, TryNext, TryMade, TryDraft, TryNone string
	TryLook, TryRead, TryBusy, TrySlow, TryFail, TryAgain   string
	// AskTrial is said of a chat that is taken on while only drafts are written.
	AskTrial string
	// WeChatGroup is said before a group in WeChat is taken on, and
	// WeChatLimits before any chat there.
	WeChatGroup, WeChatLimits string
}

var firstZh = First{
	Try: "现在试一条", TrySub: "只给你看，不会发出去", TryDo: "写一份看看", TryLook: "正在找一条合适的消息…", TryRead: "正在看前面聊了什么…", TryBusy: "正在写回复…", TrySlow: "还在写，再等一下…", TryFail: "没写出来。看看选的 AI 能不能用，再试一次", TryAgain: "再试一次", TryNext: "换一条", TryMade: "编的例子", TryDraft: "式神会这样回", TryNone: "这条它觉得不用回",
	Title: "你走开的时候，式神替你回消息", Sub: "用你自己的账号回。你一说话，它就让开。",
	Service: "值班服务", ServiceGet: "从 GitHub 下载，核对后放到 ~/.local/bin。登录后在后台运行，关掉窗口也照常。系统提示后台运行时，它叫 shikigami", ServiceHere: "命令行已经装好。点「开始」后在后台运行，关掉窗口也照常。系统提示后台运行时，它叫 shikigami",
	Skill: "给 AI 的使用说明", SkillSub: "这台 Mac 上有 Claude Code、Codex 或 Pi 才放，之后可以直接让它们用式神",
	Quiet: "选好对话之前，谁都不回", QuietSub: "聊天记录和设置只存在这台 Mac 上。写回复时，相关的消息会交给你选的 AI",
	Anytime: "随时可以停下，下次接着来", Start: "开始", Starting: "正在准备…", Fetching: "正在下载，要一两分钟",
	Failed: "没有装好", FailedSub: "多半是网络断了，或者连不上 GitHub。可以直接再点一次「开始」。", Details: "复制错误详情",
	Steps: [5]string{"推荐安装", "聊天软件", "选 AI", "选对话", "开始值班"},
	Which: "你用什么聊天", WhichSub: "先连一个就能开始，以后在设置里随时能再加。连上以后也不会马上回消息，后面还要你选对话。",
	Install: "安装并登录", Needs: "先准备好：Apple 芯片的 Mac，和一个 Telegram 账号。激活码在 Telegram 里申请：先关注频道 t.me/wechatuse，再私聊 @WechatCliBot。审核是人工的，要 1 到 24 小时。装的是 wechat-use 和一个专用微信，不动你平时用的那个。系统如果提示要装苹果的开发者工具，装完回来再点一次。",
	Risk:    "这不是腾讯的工具，专用微信会被重新签名。据媒体报道，微信 12 月 3 日公告把自动回复和账号多开列为外挂，代答和专用微信都算，账号可能被处置，重要的号别用。只写草稿、自己发，风险会小一些，但还在。后果要自己承担。",
	RiskYes: "我知道有风险，用自己的账号试",
	AI:      "谁来写回复", AISub: "用你已有的 AI，额度算在你自己的账号上。以后可以在设置里换。", AISafe: "写回复时，AI 只拿到这个对话里要用的内容，用不了你的文件、终端和网络。",
	Chats: "先交给它哪几个对话", ChatsSub: "没选的照旧，只有你自己回。随时能加能减。",
	Drafts: "先试写", Live: "直接替我回", DraftSub: "试写时只写草稿给你看，不会发出去。看着满意了再打开。",
	Done: "都准备好了", DoneTrial: "正在试写，草稿会出现在总览里。", DoneLive: "已经在值班，会用你的账号回复。", DoneNone: "还没有选对话，现在谁都不回。到「对话」里打开就行。",
	Speak: "想自己回就直接说话", SpeakSub: "你在对话里说一句，式神让开五分钟。点「暂停」就一直归你",
	Asleep: "Mac 睡着时不值班", AsleepSub: "合上盖子或断网就停，醒来后接着看",
	Icon: "图标在屏幕右上角", IconSub: "在那里全部暂停，或者打开这个窗口",
	Here: "人不在 Mac 前时，提醒发到你和自己的聊天", HereSub: "接管对话以后，要你定的和出事的会发过去。要你定的事会一直留着，回来在 App 里也能答", HereWeChat: "接管对话以后，要你定的和出事的会发到文件传输助手。手机不一定会响，微信掉线时发不出去。要你定的事会一直留着，回来在 App 里答",
	Meanwhile: "微信还没连上也可以点「下一步」，先把 AI 选好。", Waits: "微信还没连上。收到激活码后，到「设置」的「聊天软件」里接着设置微信，再去「对话」里选人。", NotYet: "还差连上微信",
	Back: "上一步", Next: "下一步", Skip: "先跳过", Later: "以后再说", Finish: "完成", Open: "打开总览",
	AskTrial:     "现在是试写：新消息来了只写草稿给你看，不会发出去。",
	WeChatGroup:  "群里有人 @你或者回复你，它会接；别的话值班先看，值得接的才接，默认一小时最多回 10 条。",
	WeChatLimits: "图片、语音、转账留给你回。专用微信的窗口在最前面时发不出去，等你切走再发，过了 30 分钟就不发了，会提醒你。",
}

var firstEn = First{
	Try: "Try one now", TrySub: "Only you see it, nothing is sent", TryDo: "Write a draft", TryLook: "Looking for a message…", TryRead: "Reading what was said before…", TryBusy: "Writing the reply…", TrySlow: "Still writing, a moment more…", TryFail: "Nothing was written. Check that the AI you chose works, then try again", TryAgain: "Try again", TryNext: "Another one", TryMade: "A made-up message", TryDraft: "Shikigami would answer", TryNone: "It would not answer this one",
	Title: "Shikigami answers while you are away", Sub: "From your own account. It steps aside as soon as you write.",
	Service: "The on-call service", ServiceGet: "Downloaded from GitHub, checked, and put into ~/.local/bin. It runs in the background after you log in, also with this window closed. macOS calls it shikigami when it tells you about it", ServiceHere: "The command is installed. After Start it runs in the background, also with this window closed. macOS calls it shikigami when it tells you about it",
	Skill: "Instructions for your AI", SkillSub: "Only if Claude Code, Codex or Pi is on this Mac. You can then ask them to use Shikigami",
	Quiet: "Nobody gets a reply before you choose chats", QuietSub: "Chats and settings stay on this Mac. To write a reply, the messages it needs go to the AI you choose",
	Anytime: "Stop at any time and go on later", Start: "Start", Starting: "Getting ready…", Fetching: "Downloading, this takes a minute or two",
	Failed: "It was not installed", FailedSub: "Most likely the network broke off, or GitHub cannot be reached. Just press Start again.", Details: "Copy the error",
	Steps: [5]string{"Extras", "Chat app", "AI", "Chats", "On call"},
	Which: "Where do you chat?", WhichSub: "One is enough to begin, and you can add more in the settings. Nothing is answered yet once it is connected: you choose the chats two steps on.",
	Install: "Install and sign in", Needs: "Have these ready: a Mac with Apple silicon and a Telegram account. You ask for the activation code in Telegram: follow the channel t.me/wechatuse, then write to @WechatCliBot. A person approves it, which takes 1 to 24 hours. This installs wechat-use and a second WeChat, and leaves your everyday one alone. If macOS offers to install Apple's developer tools, let it finish, then come back and click again.",
	Risk:    "This is not a Tencent tool, and the second WeChat is signed anew. According to press reports, WeChat announced on December 3 that automatic replies and running several WeChats count as banned tools. Both apply here, so the account may be penalised: do not use one that matters to you. Sending the drafts yourself lowers the risk but does not remove it. You bear it.",
	RiskYes: "I know the risk and try it with my own account",
	AI:      "Who writes the replies?", AISub: "An AI you already have, on your own allowance there. You can change it in the settings.", AISafe: "To write a reply, the AI gets only what it needs from that chat. It cannot use your files, terminal or network.",
	Chats: "Which chats does it take first?", ChatsSub: "The others stay as they are, and only you answer them. Add or remove some at any time.",
	Drafts: "Drafts first", Live: "Answer for me", DraftSub: "With drafts first, it only shows you what it would write and sends nothing. Switch it on once you like them.",
	Done: "Everything is ready", DoneTrial: "It writes drafts now. They show in the overview.", DoneLive: "It is on call and answers from your account.", DoneNone: "No chat is chosen yet, so nobody gets a reply. Switch some on under Chats.",
	Speak: "To answer yourself, just write", SpeakSub: "After a word of yours in a chat, Shikigami stays out of it for five minutes. Pause keeps it yours",
	Asleep: "Off call while the Mac sleeps", AsleepSub: "It stops with the lid closed or no network, and catches up afterwards",
	Icon: "The icon is at the top right of the screen", IconSub: "Pause everything there, or open this window",
	Here: "Away from this Mac, reminders go to your chat with yourself", HereSub: "Once a chat is covered, decisions and faults are sent there. What needs your decision also stays in the app until you answer", HereWeChat: "Once a chat is covered, decisions and faults are sent to File Transfer. Your phone may not ring, and nothing goes out while WeChat is signed out. What needs your decision stays in the app until you answer there",
	Meanwhile: "You can press Next before WeChat is connected, and choose the AI in the meantime.", Waits: "WeChat is not connected yet. Once you have the activation code, go on with WeChat in Settings under Chat apps, then choose people under Chats.", NotYet: "WeChat still has to be connected",
	Back: "Back", Next: "Next", Skip: "Skip", Later: "Later", Finish: "Finish", Open: "Open the overview",
	AskTrial:     "You are on trial: for new messages it only shows you a draft and sends nothing.",
	WeChatGroup:  "In a group it answers when somebody mentions you with @ or replies to you. Of the rest it takes up only what is worth an answer, by default at most 10 messages an hour.",
	WeChatLimits: "Pictures, voice messages and transfers are left to you. Nothing can be sent while the window of the second WeChat is in front: the reply waits until you switch away, and after 30 minutes it is dropped and you are told.",
}

var firstJa = First{
	Try: "今すぐ試す", TrySub: "見えるのはあなただけ。送信はしません", TryDo: "下書きを作る", TryLook: "メッセージを探しています…", TryRead: "これまでの会話を読んでいます…", TryBusy: "返信を書いています…", TrySlow: "まだ書いています。もう少しお待ちください…", TryFail: "書けませんでした。選んだ AI が使えるか確認して、もう一度お試しください", TryAgain: "もう一度", TryNext: "別のメッセージ", TryMade: "例文です", TryDraft: "式神ならこう返します", TryNone: "これには返信不要と判断しました",
	Title: "席を外している間、式神が代わりに返信します", Sub: "あなた自身のアカウントで返信します。あなたが書き込むと、すぐに手を引きます。",
	Service: "当番サービス", ServiceGet: "GitHub からダウンロードし、確認してから ~/.local/bin に入れます。ログイン後はバックグラウンドで動き、ウィンドウを閉じても続きます。macOS の通知では shikigami と表示されます", ServiceHere: "コマンドはインストール済みです。「始める」を押すとバックグラウンドで動き、ウィンドウを閉じても続きます。macOS の通知では shikigami と表示されます",
	Skill: "AI 向けの説明書", SkillSub: "この Mac に Claude Code、Codex、Pi がある場合だけ入れます。その後は直接、式神を使うよう頼めます",
	Quiet: "チャットを選ぶまで、だれにも返信しません", QuietSub: "チャットと設定はこの Mac にだけ保存します。返信を書くときは、必要なメッセージを選んだ AI に渡します",
	Anytime: "いつでも中断して、続きから再開できます", Start: "始める", Starting: "準備しています…", Fetching: "ダウンロード中です。1、2 分かかります",
	Failed: "インストールできませんでした", FailedSub: "ネットワークが切れたか、GitHub に接続できないようです。もう一度「始める」を押してください。", Details: "エラーをコピー",
	Steps: [5]string{"おすすめ", "チャットアプリ", "AI", "チャット", "当番開始"},
	Which: "どのアプリでチャットしますか？", WhichSub: "1 つ接続すれば始められます。あとから設定で追加できます。接続してもすぐには返信しません。先にチャットを選びます。",
	Install: "入れてログイン", Needs: "先に用意するもの：Apple シリコンの Mac と Telegram のアカウント。有効化コードは Telegram で申請します。チャンネル t.me/wechatuse をフォローしてから、@WechatCliBot にメッセージを送ってください。人が審査し、1〜24 時間かかります。wechat-use と専用の WeChat を入れますが、普段の WeChat には触れません。macOS が Apple の開発者ツールのインストールを求めたら、終わってからもう一度クリックしてください。",
	Risk:    "Tencent のツールではなく、専用の WeChat は署名し直されます。報道によると、WeChat は 12 月 3 日の公告で自動返信と複数起動を不正ツールに挙げました。どちらにも当たるため、アカウントが処分されるおそれがあります。大切なアカウントでは使わないでください。下書きを自分で送れば危険は減りますが、なくなりません。責任は自分で負うことになります。",
	RiskYes: "リスクを理解し、自分のアカウントで試します",
	AI:      "返信を書く AI", AISub: "すでにお使いの AI を使い、利用枠もそちらのものです。あとから設定で変えられます。", AISafe: "返信を書くとき、AI に渡るのはそのチャットの必要な内容だけです。ファイル、ターミナル、ネットワークは使えません。",
	Chats: "最初にどのチャットを任せますか？", ChatsSub: "選ばないチャットは今までどおり、返信するのは自分だけです。いつでも増減できます。",
	Drafts: "まず下書き", Live: "代わりに返信", DraftSub: "「まず下書き」では下書きを見せるだけで、送信しません。納得してから切り替えてください。",
	Done: "準備ができました", DoneTrial: "下書きを始めています。概要に表示されます。", DoneLive: "当番中です。あなたのアカウントで返信します。", DoneNone: "まだチャットを選んでいないため、だれにも返信しません。「チャット」でオンにしてください。",
	Speak: "自分で返すときは、そのまま書くだけ", SpeakSub: "チャットに一言書くと、式神は 5 分間手を引きます。「一時停止」でずっと自分のものになります",
	Asleep: "Mac のスリープ中は当番も休みます", AsleepSub: "ふたを閉じるかネットワークが切れると止まり、復帰後に続きを確認します",
	Icon: "アイコンは画面の右上にあります", IconSub: "そこからすべて一時停止したり、このウィンドウを開いたりできます",
	Here: "Mac から離れているときは、自分とのチャットに通知します", HereSub: "チャットを任せると、判断が必要なことと問題をそこに送ります。判断が必要なことはアプリにも残り、戻ってから答えられます", HereWeChat: "チャットを任せると、判断が必要なことと問題をファイル転送に送ります。スマホが鳴らないことがあり、WeChat がログアウトしている間は送れません。判断が必要なことはアプリに残るので、戻ってから答えてください",
	Meanwhile: "WeChat がつながる前でも「次へ」で進み、先に AI を選べます。", Waits: "WeChat はまだつながっていません。有効化コードが届いたら、「設定」の「チャットアプリ」で WeChat の設定を続け、「チャット」で相手を選んでください。", NotYet: "あとは WeChat の接続だけです",
	Back: "戻る", Next: "次へ", Skip: "スキップ", Later: "あとで", Finish: "完了", Open: "概要を開く",
	AskTrial:     "今は試し書き中です。新着には下書きを見せるだけで、送信しません。",
	WeChatGroup:  "グループでは、@ であなたに呼びかけた人や、あなたに返信した人に答えます。ほかの発言は、答える価値があるものだけに返信します。初期設定では 1 時間に最大 10 件です。",
	WeChatLimits: "画像、音声、送金には返信せず、あなたに任せます。専用の WeChat のウィンドウが最前面にある間は送信できません。別のウィンドウに切り替えると送り、30 分を過ぎると送信をやめて知らせます。",
}

var firstEs = First{
	Try: "Prueba ahora", TrySub: "Solo lo ves tú, no se envía nada", TryDo: "Escribir un borrador", TryLook: "Buscando un mensaje…", TryRead: "Leyendo lo que se dijo antes…", TryBusy: "Escribiendo la respuesta…", TrySlow: "Sigue escribiendo, un momento más…", TryFail: "No se escribió nada. Comprueba que la IA elegida funciona e inténtalo otra vez", TryAgain: "Reintentar", TryNext: "Otro mensaje", TryMade: "Un mensaje inventado", TryDraft: "Shikigami respondería", TryNone: "A este no respondería",
	Title: "Shikigami responde mientras no estás", Sub: "Desde tu propia cuenta. En cuanto escribes tú, se aparta.",
	Service: "El servicio de guardia", ServiceGet: "Se descarga de GitHub, se comprueba y va a ~/.local/bin. Funciona en segundo plano al iniciar sesión, también con esta ventana cerrada. En los avisos de macOS se llama shikigami", ServiceHere: "El comando ya está instalado. Al empezar funciona en segundo plano, también con esta ventana cerrada. En los avisos de macOS se llama shikigami",
	Skill: "Instrucciones para tu IA", SkillSub: "Solo si este Mac tiene Claude Code, Codex o Pi. Después puedes pedirles que usen Shikigami",
	Quiet: "Nadie recibe respuesta hasta que elijas chats", QuietSub: "Los chats y ajustes se quedan en este Mac. Para redactar, los mensajes necesarios van a la IA que elijas",
	Anytime: "Puedes parar y seguir más tarde", Start: "Empezar", Starting: "Preparando…", Fetching: "Descargando, tarda uno o dos minutos",
	Failed: "No se pudo instalar", FailedSub: "Seguramente se cortó la red o no se llega a GitHub. Pulsa Empezar otra vez.", Details: "Copiar el error",
	Steps: [5]string{"Extras", "App de chat", "IA", "Chats", "De guardia"},
	Which: "¿Dónde chateas?", WhichSub: "Con una basta para empezar; las demás se añaden en los ajustes. Al conectarla aún no responde a nadie: antes eliges los chats.",
	Install: "Instalar y entrar", Needs: "Ten preparado un Mac con Apple silicon y una cuenta de Telegram. El código de activación se pide en Telegram: sigue el canal t.me/wechatuse y escribe a @WechatCliBot. Lo aprueba una persona en 1 a 24 horas. Se instalan wechat-use y otro WeChat, sin tocar el tuyo de siempre. Si macOS ofrece instalar las herramientas de desarrollo de Apple, espera a que termine y vuelve a pulsar.",
	Risk:    "No es una herramienta de Tencent y ese WeChat se vuelve a firmar. Según la prensa, WeChat anunció el 3 de diciembre que las respuestas automáticas y tener varios WeChat abiertos cuentan como herramientas prohibidas. Aquí se dan ambas cosas y la cuenta puede recibir una sanción: no uses una que te importe. Enviar tú los borradores reduce el riesgo, pero no lo elimina. El riesgo es tuyo.",
	RiskYes: "Conozco el riesgo y lo pruebo con mi propia cuenta",
	AI:      "¿Quién redacta las respuestas?", AISub: "Una IA que ya tengas, con tu propia cuota. Puedes cambiarla en los ajustes.", AISafe: "Para redactar, la IA recibe solo lo necesario de ese chat. No puede usar tus archivos, la terminal ni la red.",
	Chats: "¿Qué chats le dejas primero?", ChatsSub: "Los demás siguen igual y solo respondes tú. Añade o quita cuando quieras.",
	Drafts: "Primero borradores", Live: "Responder por mí", DraftSub: "Con los borradores solo te enseña lo que escribiría y no envía nada. Actívalo cuando te convenzan.",
	Done: "Todo listo", DoneTrial: "Ya escribe borradores. Aparecen en el resumen.", DoneLive: "Está de guardia y responde desde tu cuenta.", DoneNone: "Aún no has elegido chats, así que nadie recibe respuesta. Activa alguno en Chats.",
	Speak: "Para responder tú, solo escribe", SpeakSub: "Tras un mensaje tuyo, Shikigami deja ese chat cinco minutos. Con Pausar queda en tus manos",
	Asleep: "Con el Mac en reposo no hay guardia", AsleepSub: "Se para con la tapa cerrada o sin red, y al volver se pone al día",
	Icon: "El icono está arriba a la derecha", IconSub: "Páusalo todo desde ahí o abre esta ventana",
	Here: "Lejos de este Mac, los avisos van a tu chat contigo mismo", HereSub: "Cuando cubra algún chat, las decisiones y los fallos se envían allí. Lo que debes decidir también se queda en la app hasta que respondas", HereWeChat: "Cuando cubra algún chat, las decisiones y los fallos se envían a la transferencia de archivos. Puede que el móvil no suene, y nada sale si WeChat está sin sesión. Lo que debes decidir se queda en la app hasta que respondas allí",
	Meanwhile: "Puedes pulsar Siguiente antes de que WeChat se conecte y elegir la IA mientras tanto.", Waits: "WeChat aún no está conectado. Cuando tengas el código de activación, sigue con WeChat en Ajustes, Apps de chat, y luego elige personas en Chats.", NotYet: "Falta conectar WeChat",
	Back: "Atrás", Next: "Siguiente", Skip: "Omitir", Later: "Más tarde", Finish: "Terminar", Open: "Abrir el resumen",
	AskTrial:     "Estás en prueba: ante un mensaje nuevo solo te enseña un borrador y no envía nada.",
	WeChatGroup:  "En un grupo responde cuando alguien te menciona con @ o te contesta. Del resto solo atiende lo que merece respuesta, por defecto con 10 mensajes por hora como máximo.",
	WeChatLimits: "Las imágenes, los audios y las transferencias te los deja a ti. No puede enviar mientras la ventana del otro WeChat está delante: la respuesta espera a que cambies de ventana, y a los 30 minutos se descarta y se te avisa.",
}
