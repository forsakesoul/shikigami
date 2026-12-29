package words

// Join is the small window that connects Slack with keys the user pastes.
type Join struct {
	// The steps, with the buttons and fields of each.
	Title, Make, MakeIt, User, Where, App, WhereApp, Safe string
	// Once it is connected, and after it was disconnected.
	Connected, Live, NotLive, Save, Cut, CutSub string
	OffTitle, Delete, DeleteIt, Close           string
	// Channels, which take more permissions.
	Channels, InChannels, NoChannels, AddChannels string
}

var joinZh = Join{
	Channels: "频道里有人 @ 我也接。应用会能读你所在的全部频道，Slack 没有更小的权限", InChannels: "频道里 @ 你的也能接，在「对话」里选频道", NoChannels: "现在只接私聊", AddChannels: "加上频道…",
	Title:     "连接 Slack（试用）",
	Make:      "1. 创建应用。设置都填好了，选你的工作区，点创建。只给你自己用，不要分发",
	MakeIt:    "打开 Slack",
	User:      "2. 把应用装到工作区，再复制 User OAuth Token。如果 Slack 让你提交申请，等管理员批准后再回来",
	Where:     "在 OAuth & Permissions 页面，以 xoxp- 开头",
	App:       "3. 可选：贴上 App-Level Token，新消息即时收到。没有它，大约每十秒看一次",
	WhereApp:  "在 Basic Information 页面生成，权限选 connections:write，以 xapp- 开头",
	Safe:      "token 只存在这台 Mac 上。接管的聊天会交给写回复的 AI",
	Connected: "已连接 Slack。先只写草稿，去「对话」里选要接管的人",
	Live:      "新消息即时收到",
	NotLive:   "新消息大约每十秒看一次。贴上 App-Level Token 就能即时收到",
	Save:      "保存",
	Cut:       "断开",
	CutSub:    "断开会停止 Slack 值班，并删除这台 Mac 上的 token",
	OffTitle:  "已断开 Slack",
	Delete:    "Slack 里的应用要你自己删",
	DeleteIt:  "打开应用页面",
	Close:     "关闭",
}

var joinEn = Join{
	Channels: "Also in channels, where somebody mentions me. The app can then read every channel you are in; Slack has no smaller permission", InChannels: "Channels can be covered too, where somebody mentions you. Choose them under Chats", NoChannels: "Direct chats only for now", AddChannels: "Add channels…",
	Title:     "Connect Slack (beta)",
	Make:      "1. Create the app. Everything is filled in: choose your workspace and click Create. It is for you alone, so do not distribute it",
	MakeIt:    "Open Slack",
	User:      "2. Install the app to the workspace and copy the User OAuth Token. If Slack asks you to send a request, come back once an admin has approved it",
	Where:     "On the page OAuth & Permissions. Starts with xoxp-",
	App:       "3. Optional: paste the App-Level Token and new messages arrive at once. Without it they are looked for about every ten seconds",
	WhereApp:  "Made on the page Basic Information, with the scope connections:write. Starts with xapp-",
	Safe:      "The tokens stay on this Mac. Chats you hand over go to the AI that writes the replies",
	Connected: "Slack is connected. Replies are only drafted at first. Choose whom to cover under Chats",
	Live:      "New messages arrive at once",
	NotLive:   "New messages are looked for about every ten seconds. With an App-Level Token they arrive at once",
	Save:      "Save",
	Cut:       "Disconnect",
	CutSub:    "Disconnecting stops on-call in Slack and deletes the tokens on this Mac",
	OffTitle:  "Slack is disconnected",
	Delete:    "The app in Slack is yours to delete",
	DeleteIt:  "Open the apps page",
	Close:     "Close",
}

var joinJa = Join{
	Channels: "チャンネルで自分がメンションされたときも対応する。アプリは参加中の全チャンネルを読めるようになります。Slack にこれより狭い権限はありません", InChannels: "チャンネルでのメンションにも対応できます。「チャット」でチャンネルを選んでください", NoChannels: "今は個人チャットだけです", AddChannels: "チャンネルを追加…",
	Title:     "Slack を接続（試用版）",
	Make:      "1. アプリを作成します。設定は入力済みです。ワークスペースを選んで作成してください。自分専用です。配布しないでください",
	MakeIt:    "Slack を開く",
	User:      "2. アプリをワークスペースに入れ、User OAuth Token をコピーします。申請を求められたら、管理者の承認後に戻ってきてください",
	Where:     "OAuth & Permissions ページにあり、xoxp- で始まります",
	App:       "3. 任意: App-Level Token を貼り付けると、新着がすぐ届きます。ない場合は約 10 秒ごとに確認します",
	WhereApp:  "Basic Information ページで、スコープ connections:write を選んで作成します。xapp- で始まります",
	Safe:      "トークンはこの Mac にだけ保存します。任せたチャットは返信を書く AI に渡されます",
	Connected: "Slack を接続しました。最初は下書きだけです。「チャット」で任せる相手を選んでください",
	Live:      "新着はすぐ届きます",
	NotLive:   "新着は約 10 秒ごとに確認します。App-Level Token を貼り付けるとすぐ届きます",
	Save:      "保存する",
	Cut:       "切断",
	CutSub:    "切断すると Slack の当番を止め、この Mac のトークンを削除します",
	OffTitle:  "Slack を切断しました",
	Delete:    "Slack 側のアプリはご自身で削除してください",
	DeleteIt:  "アプリのページを開く",
	Close:     "閉じる",
}

var joinEs = Join{
	Channels: "También en canales, cuando alguien me menciona. La app podrá leer todos los canales en los que estás; Slack no tiene un permiso menor", InChannels: "También puede cubrir canales, cuando alguien te menciona. Elígelos en Chats", NoChannels: "Por ahora solo chats directos", AddChannels: "Añadir canales…",
	Title:     "Conectar Slack (beta)",
	Make:      "1. Crea la app. Todo está rellenado: elige tu espacio de trabajo y créala. Es solo para ti, no la distribuyas",
	MakeIt:    "Abrir Slack",
	User:      "2. Instala la app en el espacio de trabajo y copia el User OAuth Token. Si Slack te pide enviar una solicitud, vuelve cuando un administrador la apruebe",
	Where:     "En la página OAuth & Permissions. Empieza por xoxp-",
	App:       "3. Opcional: pega el App-Level Token y los mensajes llegan al instante. Sin él se buscan cada diez segundos más o menos",
	WhereApp:  "Se crea en la página Basic Information, con el permiso connections:write. Empieza por xapp-",
	Safe:      "Los tokens se quedan en este Mac. Los chats que cubras pasan a la IA que escribe las respuestas",
	Connected: "Slack está conectado. Al principio solo escribe borradores. Elige a quién cubrir en Chats",
	Live:      "Los mensajes llegan al instante",
	NotLive:   "Los mensajes se buscan cada diez segundos más o menos. Con un App-Level Token llegan al instante",
	Save:      "Guardar",
	Cut:       "Desconectar",
	CutSub:    "Al desconectar se detiene la guardia en Slack y se borran los tokens de este Mac",
	OffTitle:  "Slack está desconectado",
	Delete:    "La app en Slack la borras tú",
	DeleteIt:  "Abrir la página de apps",
	Close:     "Cerrar",
}
