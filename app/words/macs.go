package words

// Macs is what is said about the user's other Macs.
type Macs struct {
	Section, This                       string
	Connect, ConnectSub, ConnectMenu    string
	Let, LetSub, Show, ScanSub, Copied  string
	Same, Ours, OursSub, Match, Waiting string
	Refused, NoReply, Self, Old         string
	Paired, Unreached                   func(name string) string
	Rename, Save, Part, Switch          string
	NewName                             string
	Off, Joining                        string
	Last, OnThen                        func(ago string) string
	Looking, Back, Else                 func(name string) string
	Twice                               func(app string) string
	TwiceSub                            string
	Elsewhere, ElsewhereSub             string
	UnreachedSub, Gone, GoneSub         string
	Versions, VersionsSub               string
	None, NoneSub                       string
}

var macsZh = Macs{
	Section: "设备", This: "这台",
	Connect: "连接另一台 Mac", ConnectSub: "在那台的式神里打开「设置 > 设备」，点「显示二维码和链接」，再点「复制链接」。回到这台点「粘贴链接」。两边数字一样，再在两边各点一次同意。", ConnectMenu: "连接另一台 Mac…",
	Let: "让别的设备连这台", LetSub: "手机扫码，另一台 Mac 用链接。30 分钟内有效，只能连一台。", Show: "显示二维码和链接",
	ScanSub: "手机扫码。另一台 Mac 用链接，在它的「设置 > 设备」里粘贴。30 分钟内有效，只能连一台。", Copied: "已复制。只发给你自己的设备",
	Same: "那台 Mac 上是同一组数字，才点「允许」。允许以后，两台可以互相切换，各自能开关对方的值班、同意对方的请示。",
	Ours: "两台 Mac 上的数字一样吗？", OursSub: "一样就在那台点「允许」，在这台点「数字一致」。连上以后，两台可以互相切换。", Match: "数字一致", Waiting: "等那台点「允许」…",
	Refused: "那台 Mac 拒绝了", NoReply: "没连上。看看那台是不是开着，再重新复制一次链接", Self: "这是这台自己的链接，要到另一台上复制", Old: "两台的式神版本对不上，都更新一下再连",
	Paired: named("已连接「%s」"), Unreached: named("连不上「%s」"),
	Rename: "改名", Save: "保存", Part: "断开", Switch: "切过去", NewName: "名字",
	Off: "连不上", Joining: "正在连接",
	Last: named("上次连上是%s"), OnThen: named("%s还在值班。现在是不是还在回复，不知道"),
	Looking: named("现在看的是「%s」，点的都算在那台上"), Back: named("切回「%s」"), Else: named("「%s」正在值班，这台没有回复消息"),
	Twice:     named("两台都在值班，接的是同一个%s账号"),
	TwiceSub:  "对方可能收到两条回复。暂停其中一台，或者取消那边的接管。",
	Elsewhere: "这几页要到那台上看", ElsewhereSub: "会话、人脉、待办、日程、记忆、工具、邮件。信任谁、连接聊天软件也要在那台上改。",
	UnreachedSub: "看看那台是不是开着、联着网，式神 App 有没有在运行。\n连不上的时候，它可能还在回复消息。",
	Gone:         "那台已经断开了这台", GoneSub: "要再连，先在「设置 > 设备」里断开，再重新配对。",
	Versions: "两台的版本对不上", VersionsSub: "把两台的式神都更新到最新版，就能看了。那台的值班不受影响。",
	None: "那台还没有开始值班", NoneSub: "先到那台上把式神设置好，再回来看。",
}

var macsEn = Macs{
	Section: "Devices", This: "This Mac",
	Connect: "Connect another Mac", ConnectSub: "In Shikigami on that Mac, open Settings > Devices, choose “Show code and link”, then “Copy link”. Come back here and choose “Paste link”. If both show the same number, agree on each of them.", ConnectMenu: "Connect another Mac…",
	Let: "Let a device connect here", LetSub: "A phone scans the code, another Mac takes the link. Works for 30 minutes and for one device.", Show: "Show code and link",
	ScanSub: "Scan it with a phone. On another Mac, paste the link in Settings > Devices. Works for 30 minutes and for one device.", Copied: "Copied. Send it only to your own devices",
	Same: "Allow it only if that Mac shows the same number. You can then switch between the two, and each can control on-call and agree to requests on the other.",
	Ours: "Do both Macs show this number?", OursSub: "If so, choose “Allow” on that Mac and “Same number” here. You can then switch between the two from either.", Match: "Same number", Waiting: "Waiting for “Allow” on that Mac…",
	Refused: "That Mac turned this one away", NoReply: "Not connected. Check that the other Mac is awake and copy a new link there", Self: "This is this Mac's own link. Copy the one on the other Mac", Old: "The two Macs have versions of Shikigami that do not fit together. Update both, then connect",
	Paired: named("Connected to “%s”"), Unreached: named("Cannot reach “%s”"),
	Rename: "Rename", Save: "Save", Part: "Disconnect", Switch: "Switch to it", NewName: "Name",
	Off: "Not reachable", Joining: "Connecting",
	Last: named("Last connected %s"), OnThen: named("Was on call %s. Whether it still answers is not known"),
	Looking: named("You are looking at “%s”. What you click happens there"), Back: named("Back to “%s”"), Else: named("“%s” is on call, this one answers nobody"),
	Twice:     named("Both Macs are on call for the same %s account"),
	TwiceSub:  "People may get two answers. Pause one of them, or stop covering the chats there.",
	Elsewhere: "Only on that Mac", ElsewhereSub: "Sessions, People, To-dos, Dates, Memory, Tools and Mail. Whom to trust and which chat apps are connected is changed there too.",
	UnreachedSub: "Check that it is awake and online, and that Shikigami is running there.\nIt may still be answering while it cannot be reached from here.",
	Gone:         "That Mac disconnected this one", GoneSub: "To connect again, disconnect it in Settings > Devices first, then pair the two anew.",
	Versions: "The versions do not fit together", VersionsSub: "Update Shikigami on both Macs to look at it from here. On-call there goes on as before.",
	None: "Nobody is on call there yet", NoneSub: "Set up Shikigami on that Mac first.",
}

var macsJa = Macs{
	Section: "デバイス", This: "この Mac",
	Connect: "別の Mac をつなぐ", ConnectSub: "つなぎたい Mac の式神で「設定 > デバイス」を開き、「コードとリンクを表示」、「リンクをコピー」の順に押します。この Mac に戻って「リンクを貼り付け」を押してください。両方に同じ数字が出たら、それぞれで同意します。", ConnectMenu: "別の Mac をつなぐ…",
	Let: "ほかのデバイスからつなぐ", LetSub: "スマホはコードを読み取り、別の Mac はリンクを使います。30 分間、1 台だけ使えます。", Show: "コードとリンクを表示",
	ScanSub: "スマホで読み取ってください。別の Mac では「設定 > デバイス」でリンクを貼り付けます。30 分間、1 台だけ使えます。", Copied: "コピーしました。自分のデバイスにだけ送ってください",
	Same: "その Mac に同じ数字が出ているときだけ許可してください。許可すると 2 台を互いに切り替えられ、相手の当番の切り替えや依頼への同意もできるようになります。",
	Ours: "2 台の数字は同じですか？", OursSub: "同じなら、相手の Mac で「許可」、この Mac で「数字は同じ」を押してください。つながると、どちらからでも切り替えられます。", Match: "数字は同じ", Waiting: "相手の Mac での「許可」を待っています…",
	Refused: "相手の Mac に拒否されました", NoReply: "つながりませんでした。相手の Mac が起動しているか確認し、リンクをもう一度コピーしてください", Self: "この Mac 自身のリンクです。もう 1 台の Mac でコピーしてください", Old: "2 台の式神のバージョンが合いません。両方を更新してからつないでください",
	Paired: named("「%s」につながりました"), Unreached: named("「%s」につながりません"),
	Rename: "名前を変更", Save: "保存する", Part: "接続を解除", Switch: "切り替える", NewName: "名前",
	Off: "つながりません", Joining: "接続しています",
	Last: named("最後の接続は%s"), OnThen: named("%sは当番中でした。今も返信しているかは分かりません"),
	Looking: named("「%s」を表示中です。操作はその Mac で行われます"), Back: named("「%s」に戻る"), Else: named("「%s」が当番中です。この Mac は返信していません"),
	Twice:     named("2 台とも同じ %s アカウントで当番中です"),
	TwiceSub:  "相手に返信が 2 通届くことがあります。どちらかを一時停止するか、対応するチャットを外してください。",
	Elsewhere: "その Mac でだけ見られるもの", ElsewhereSub: "セッション、人脈、ToDo、予定、記憶、ツール、メール。信頼する人やチャットアプリの接続も、その Mac で変更します。",
	UnreachedSub: "電源が入っていてネットにつながっているか、式神のアプリが動いているか確認してください。\nつながらない間も、返信を続けている可能性があります。",
	Gone:         "相手の Mac が接続を解除しました", GoneSub: "もう一度つなぐには、「設定 > デバイス」で接続を解除してから、ペアリングし直してください。",
	Versions: "バージョンが合いません", VersionsSub: "両方の Mac の式神を更新すると表示できます。その Mac の当番はそのまま続きます。",
	None: "その Mac ではまだ当番が始まっていません", NoneSub: "先にその Mac で式神を設定してください。",
}

var macsEs = Macs{
	Section: "Dispositivos", This: "Este Mac",
	Connect: "Conectar otro Mac", ConnectSub: "En Shikigami del otro Mac, abre Ajustes > Dispositivos, pulsa «Mostrar código y enlace» y luego «Copiar enlace». Vuelve aquí y pulsa «Pegar enlace». Si los dos muestran el mismo número, acepta en cada uno.", ConnectMenu: "Conectar otro Mac…",
	Let: "Permitir que otro dispositivo se conecte", LetSub: "El teléfono escanea el código y el otro Mac usa el enlace. Vale 30 minutos y para un solo dispositivo.", Show: "Mostrar código y enlace",
	ScanSub: "Escanéalo con el teléfono. En otro Mac, pega el enlace en Ajustes > Dispositivos. Vale 30 minutos y para un solo dispositivo.", Copied: "Copiado. Envíalo solo a tus propios dispositivos",
	Same: "Permítelo solo si ese Mac muestra el mismo número. Podrás cambiar entre los dos, y cada uno podrá controlar la guardia y aceptar solicitudes en el otro.",
	Ours: "¿Muestran los dos Mac este número?", OursSub: "Si es así, pulsa «Permitir» en el otro Mac y «Mismo número» aquí. Después podrás cambiar entre los dos desde cualquiera.", Match: "Mismo número", Waiting: "Esperando «Permitir» en el otro Mac…",
	Refused: "El otro Mac rechazó la conexión", NoReply: "No se conectó. Comprueba que el otro Mac está encendido y copia allí un enlace nuevo", Self: "Es el enlace de este mismo Mac. Copia el del otro", Old: "Las versiones de Shikigami de los dos Mac no encajan. Actualiza ambos y vuelve a conectar",
	Paired: named("Conectado a «%s»"), Unreached: named("No hay conexión con «%s»"),
	Rename: "Cambiar nombre", Save: "Guardar", Part: "Desconectar", Switch: "Cambiar a este", NewName: "Nombre",
	Off: "Sin conexión", Joining: "Conectando",
	Last: named("Última conexión: %s"), OnThen: named("Estaba de guardia %s. No se sabe si sigue respondiendo"),
	Looking: named("Estás viendo «%s». Lo que pulses ocurre allí"), Back: named("Volver a «%s»"), Else: named("«%s» está de guardia; este no responde a nadie"),
	Twice:     named("Los dos Mac están de guardia con la misma cuenta de %s"),
	TwiceSub:  "Pueden llegar dos respuestas. Pausa uno de los dos o deja de cubrir allí los chats.",
	Elsewhere: "Solo en ese Mac", ElsewhereSub: "Sesiones, Personas, Tareas, Fechas, Memoria, Herramientas y Correo. En quién confiar y qué apps de chat están conectadas también se cambia allí.",
	UnreachedSub: "Comprueba que está encendido y en línea, y que Shikigami está abierto allí.\nPuede que siga respondiendo aunque no haya conexión desde aquí.",
	Gone:         "Ese Mac desconectó este", GoneSub: "Para volver a conectar, desconéctalo primero en Ajustes > Dispositivos y vincula los dos de nuevo.",
	Versions: "Las versiones no encajan", VersionsSub: "Actualiza Shikigami en los dos Mac para verlo desde aquí. La guardia de allí sigue como antes.",
	None: "Allí todavía no hay guardia", NoneSub: "Configura primero Shikigami en ese Mac.",
}
