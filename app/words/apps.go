package words

import (
	"fmt"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Apps is about the chat apps: which are connected, and what needs Lark. Title
// is that of all connections.
type Apps struct {
	Title, On, OnAll                       string
	OnN                                    func(chats int) string
	SignedOut, LarkOff, WeChatOff, Unclear string
	// Unfit is said where the app does not run on the user's computer.
	Unfit string
	// Beta stands behind the name of one not tried with a real account.
	DingTalkOff, DingTalkOn, Beta string
	SlackOff, SlackOn, Manage     string
	TelegramOff, TelegramOn       string
	WhatsAppOff, WhatsAppOn       string
	Steps                         Steps
	Connect, SignIn, See, Again   string
	// WeChat works in an app of its own: closed or signed out, not set up yet,
	// signed in and about to be connected.
	OpenWeChat, SetUp, WeChatShut, WeChatUnset, Almost string
	GoConnect                                          string
	Who, WhoSub, LearnOnly                             string
	// Order is how the apps are listed: first what most of those who read this
	// language work with. One that is missing here comes last.
	Order []desk.App
}

var (
	inChina = []desk.App{desk.Lark, desk.WeChat, desk.DingTalk, "wecom", desk.Slack, desk.Telegram, desk.WhatsApp}
	abroad  = []desk.App{desk.Slack, desk.Telegram, desk.WhatsApp, desk.Lark, desk.WeChat, desk.DingTalk, "wecom"}
)

var appsZh = Apps{
	Order:       inChina,
	WhatsAppOff: "没有连接。用手机扫码连接，私聊和群都能接管，先只写草稿，不发出去。WhatsApp 不允许非官方客户端，账号有可能被限制", WhatsAppOn: "群逐个选",
	SlackOff: "没有连接。能接管私聊和频道里 @ 你的，先只写草稿，不发出去", SlackOn: "频道在「管理」里设置", Manage: "管理", Steps: stepsZh,
	TelegramOff: "没有连接。用你自己的账号扫码连接，能接管私聊和群里提到你的，先只写草稿，不发出去。Telegram 的条款限制 AI，账号有被限制的风险", TelegramOn: "私聊可以全部接管，群逐个选",
	Title: "连接", On: "已连接，还没有接管对话", OnAll: "已连接，全部接管",
	OnN:       func(n int) string { return fmt.Sprintf("已连接，接管了 %d 个对话", n) },
	SignedOut: "登录过期了，新消息暂时没有人回", LarkOff: "没有连接。连上以后，人不在 Mac 旁边时也能在飞书收到提醒",
	WeChatOff:  "没有连接。要另装一个专用微信，不碰你平时用的那个，还要申请激活码。微信把自动回复和多开列为外挂，账号可能被处置，重要的号别用",
	OpenWeChat: "打开微信", SetUp: "继续设置", WeChatShut: "专用微信没打开或没登录，现在没有人回。登录好会自动连上", WeChatUnset: "专用微信还没设置好。在等激活码的话，收到后点「继续设置」", Unfit: "这台电脑用不了，微信要 Apple 芯片的 Mac", Almost: "已经登录，马上就连上",
	DingTalkOff: "没有连接。用手机钉钉扫码登录，私聊和群都能接管，先只写草稿，不发出去", DingTalkOn: "私聊可以全部接管，群逐个选", Beta: "（试用）",
	Unclear: "没有连接，暂时查不到现在的状态",
	Connect: "连接", SignIn: "登录", See: "看说明", Again: "再看一次", GoConnect: "去连接",
	Who: "连上聊天软件，就能整理谁负责什么", WhoSub: "连上任意一个就行，连上后从聊天里整理。",
	LearnOnly: "还没有连上聊天软件，连上任意一个就行。在会话里说一句谁负责什么，也会记下",
}

var appsEn = Apps{
	Order:       abroad,
	WhatsAppOff: "Not connected. Scan a code with your phone. It covers direct chats and groups, and at first replies are only drafted, not sent. WhatsApp does not allow unofficial programs, so the account may be restricted", WhatsAppOn: "Groups one by one",
	SlackOff: "Not connected. It covers direct chats and mentions in channels, and at first replies are only drafted, not sent", SlackOn: "Channels are set under Manage", Manage: "Manage", Steps: stepsEn,
	TelegramOff: "Not connected. You scan a code to connect your own account. It covers direct chats and mentions in groups, and at first replies are only drafted, not sent. Telegram's terms limit AI, and it may restrict your account", TelegramOn: "All direct chats, and groups one by one",
	Title: "Connections", On: "Connected, no chats covered yet", OnAll: "Connected, everything is covered",
	OnN:       func(n int) string { return "Connected, " + several(n, "chat") + " covered" },
	SignedOut: "Signed out, so nobody answers new messages for now", LarkOff: "Not connected. With Lark, reminders reach you away from this Mac too",
	WeChatOff:  "Not connected. It needs a second WeChat, which leaves your everyday one alone, and an activation code. WeChat counts automatic replies and a second WeChat as banned tools and may penalise the account. Do not use one that matters to you",
	OpenWeChat: "Open WeChat", SetUp: "Go on", WeChatShut: "The second WeChat is closed or signed out, so nobody answers. Sign in there and it connects by itself", WeChatUnset: "The second WeChat is not set up yet. If you wait for the activation code, press Go on once you have it", Unfit: "Not on this computer: WeChat needs a Mac with Apple silicon", Almost: "Signed in, about to connect",
	DingTalkOff: "Not connected. Sign in by scanning a code with your phone. Covers direct chats and groups, and at first replies are only drafted, not sent", DingTalkOn: "All direct chats, and groups one by one", Beta: " (beta)",
	Unclear: "Not connected, and its state cannot be read right now",
	Connect: "Connect", SignIn: "Sign in", See: "How to", Again: "Check again", GoConnect: "Connect one",
	Who: "Connect a chat app to see who does what", WhoSub: "Any one will do. It is then worked out from your chats.",
	LearnOnly: "No chat app is connected yet, and any one will do. You can also tell a session who does what, and it is noted",
}

var appsJa = Apps{
	Order:       abroad,
	WhatsAppOff: "未接続です。スマホでコードをスキャンして接続します。個人チャットとグループに対応し、最初は下書きだけで送信しません。WhatsApp は非公式のプログラムを認めておらず、アカウントが制限されることがあります", WhatsAppOn: "グループは 1 つずつ選びます",
	SlackOff: "未接続です。個人チャットと、チャンネルでのメンションに対応します。最初は下書きだけで、送信しません", SlackOn: "チャンネルは「設定」から追加できます", Manage: "設定", Steps: stepsJa,
	TelegramOff: "未接続です。コードを読み取って自分のアカウントを接続します。個人チャットと、グループでのメンションに対応します。最初は下書きだけで、送信しません。Telegram の規約は AI を制限しており、アカウントが制限されるおそれがあります", TelegramOn: "個人チャットは全部、グループは 1 つずつ選べます",
	Title: "接続", On: "接続済み。対応中のチャットはまだありません", OnAll: "接続済み。すべてに対応中",
	OnN:       func(n int) string { return fmt.Sprintf("接続済み。%d 件のチャットに対応中", n) },
	SignedOut: "ログインが切れています。新着には返信していません", LarkOff: "未接続です。接続すると、Mac を離れていても Lark に通知が届きます",
	WeChatOff:  "未接続です。専用の WeChat を別に入れ、有効化コードを申請します。普段の WeChat には触れません。WeChat は自動返信と複数起動を不正ツールとしており、アカウントが処分されるおそれがあります。大切なアカウントでは使わないでください",
	OpenWeChat: "WeChat を開く", SetUp: "設定を続ける", WeChatShut: "専用の WeChat が閉じているか、ログインしていないため、返信していません。ログインすると自動でつながります", WeChatUnset: "専用の WeChat の設定が終わっていません。有効化コードを待っている場合は、届いたら「設定を続ける」を押してください", Unfit: "このパソコンでは使えません。WeChat には Apple シリコンの Mac が必要です", Almost: "ログイン済みです。まもなくつながります",
	DingTalkOff: "未接続です。スマートフォンの DingTalk でコードを読み取ってログインします。個人チャットとグループに対応し、最初は下書きだけで送信しません", DingTalkOn: "個人チャットは全部、グループは 1 つずつ選べます", Beta: "（試用版）",
	Unclear: "未接続です。今は状態を確認できません",
	Connect: "接続", SignIn: "ログイン", See: "説明を見る", Again: "もう一度確認", GoConnect: "接続する",
	Who: "チャットアプリを接続すると、誰が何の担当かをまとめられます", WhoSub: "どれか 1 つで使えます。接続後、チャットからまとめます。",
	LearnOnly: "チャットアプリがまだ接続されていません。どれか 1 つで使えます。セッションに誰が何の担当かを伝えても記録されます",
}

var appsEs = Apps{
	Order:       abroad,
	WhatsAppOff: "Sin conectar. Se conecta escaneando un código con el teléfono. Cubre chats directos y grupos, y al principio solo escribe borradores, no los envía. WhatsApp no permite programas no oficiales y puede restringir la cuenta", WhatsAppOn: "Los grupos, uno a uno",
	SlackOff: "Sin conectar. Cubre chats directos y menciones en canales, y al principio solo escribe borradores, no los envía", SlackOn: "Los canales se ajustan en Gestionar", Manage: "Gestionar", Steps: stepsEs,
	TelegramOff: "Sin conectar. Conectas tu propia cuenta escaneando un código. Cubre chats directos y menciones en grupos, y al principio solo escribe borradores, no los envía. Las condiciones de Telegram limitan la IA y podría restringir tu cuenta", TelegramOn: "Todos los chats directos, y los grupos uno a uno",
	Title: "Conexiones", On: "Conectado, aún sin chats cubiertos", OnAll: "Conectado, todo cubierto",
	OnN:       func(n int) string { return "Conectado, " + several(n, "chat") + " en total" },
	SignedOut: "Sesión cerrada: por ahora nadie responde los mensajes nuevos", LarkOff: "Sin conectar. Con Lark, los avisos te llegan también lejos del Mac",
	WeChatOff:  "Sin conectar. Necesita un segundo WeChat, que no toca el tuyo de siempre, y un código de activación. WeChat considera herramientas prohibidas las respuestas automáticas y un segundo WeChat, y puede sancionar la cuenta. No uses una que te importe",
	OpenWeChat: "Abrir WeChat", SetUp: "Seguir", WeChatShut: "El segundo WeChat está cerrado o sin sesión y nadie responde. Entra ahí y se conecta solo", WeChatUnset: "El segundo WeChat aún no está listo. Si esperas el código de activación, pulsa Seguir cuando lo tengas", Unfit: "En este ordenador no funciona: WeChat necesita un Mac con Apple silicon", Almost: "Sesión iniciada, a punto de conectar",
	DingTalkOff: "Sin conectar. Inicia sesión escaneando un código con el móvil. Cubre chats directos y grupos, y al principio solo escribe borradores, no los envía", DingTalkOn: "Todos los chats directos, y los grupos uno a uno", Beta: " (beta)",
	Unclear: "Sin conectar; ahora no se puede leer su estado",
	Connect: "Conectar", SignIn: "Iniciar sesión", See: "Ver cómo", Again: "Comprobar", GoConnect: "Conectar una",
	Who: "Conecta una app de chat para saber quién hace qué", WhoSub: "Sirve cualquiera. Después se deduce de tus chats.",
	LearnOnly: "Aún no hay ninguna app de chat conectada; sirve cualquiera. También puedes decirle a una sesión quién lleva qué y queda anotado",
}
