package words

import "github.com/leeguooooo/shikigami/app/desk"

// Notify is what the app says of its notifications. What they say themselves
// comes from the service.
type Notify struct {
	Title                                           string
	Decide, DecideSub, Fault, FaultSub, FYI, FYISub string
	How                                             map[desk.How]string
	Lark, LarkSub, Quiet, QuietSub, NeverQuiet      string
	From, To, Try, TrySub, TryIt, Tried             string
	Denied, DeniedSub, DeniedIsland, Allow          string
	// Away is the same without Lark, for the app that stands in.
	Away                  func(app string) string
	AwaySub               string
	Stay, StaySub, OpenIt string
	// Where the island is, and on which display.
	Place, PlaceSub, PlaceRight               string
	Sides                                     [3]string // left, middle, right
	Screen, ScreenSub, ScreenGone, AllScreens string
	// Steady: the island is there also while nothing waits.
	Steady, SteadySub string
	// Yes and No are the buttons on a notification.
	Yes, No, ViewRequest string
}

var notifyZh = Notify{
	Title:  "通知",
	Decide: "要你定", DecideSub: "会话在等你点头。没答的一直留着，答了就撤",
	Fault: "出事了", FaultSub: "值班停了、登录过期、消息没发出去。同一件只报一次，好了自动撤",
	FYI: "告诉一声", FYISub: "对方回了、跟进结束了。不用你做什么",
	How:  map[desk.How]string{desk.OnIsland: "屏幕顶上的岛", desk.Banner: "弹出来", desk.List: "只进通知中心", desk.Never: "不要"},
	Lark: "人不在时发飞书", LarkSub: "离开 Mac，或者 5 分钟没理，要你定的和出事的发到飞书。告诉一声的不发",
	Quiet: "安静时间", QuietSub: "这段时间能等的不响，早上再说", NeverQuiet: "没有安静时间，随时会响", From: "从几点", To: "到几点",
	Try: "试一下", TrySub: "看看通知能不能弹出来", TryIt: "发一条试试", Tried: "发出去了，看屏幕顶上",
	Denied: "macOS 没让式神弹通知", DeniedSub: "要你定的事只能发到飞书。去系统设置里允许，马上就好", DeniedIsland: "要你定的事先显示在屏幕顶上的岛上。去系统设置里允许，就能弹出来",
	Away: func(app string) string { return "人不在时发到我的" + app }, AwaySub: "离开 Mac，或者 5 分钟没理，要你定的和出事的发到你和自己的聊天，Slack 在那里回就算数。微信（文件传输助手）、钉钉和 Telegram（收藏夹）的提醒发到那里，去 App 里答。微信的那条手机不一定会响，微信掉线时也发不出去。撤不回的事只能在 App 里点",
	Allow:  "去允许",
	Steady: "平时也显示", SteadySub: "没有事等你时，屏幕顶上也留一个小标。鼠标移上去看今天回了多少、谁在等你",
	Place: "灵动岛放在哪", PlaceSub: "和别的刘海工具挤在一起时，把它沿顶边挪到旁边", PlaceRight: "靠右时，展开的卡片会盖住右上角的系统通知横幅",
	Sides:  [3]string{"顶部靠左", "顶部居中", "顶部靠右"},
	Screen: "在哪块屏幕", ScreenSub: "选了一块，就只在那块屏幕出现", ScreenGone: "没接上，先在所有屏幕显示", AllScreens: "所有屏幕",
	Stay: "一直留在屏幕上", StaySub: "macOS 默认几秒后把通知收进通知中心。把提醒样式改成「持续」，就会留到你处理", OpenIt: "打开系统设置",
	Yes: "同意", No: "不同意", ViewRequest: "点击查看请求",
}

var notifyEn = Notify{
	Title:  "Notifications",
	Decide: "Your decision", DecideSub: "A session waits for your yes. It stays until you answer",
	Fault: "Something broke", FaultSub: "On-call stopped, a sign-in expired, a message did not go out. Told once, and gone when it works again",
	FYI: "For your information", FYISub: "Somebody answered, a follow-up ended. Nothing to do",
	How:  map[desk.How]string{desk.OnIsland: "Island at the top", desk.Banner: "Show", desk.List: "List only", desk.Never: "Off"},
	Lark: "Use Lark when I am away", LarkSub: "Decisions and faults go to Lark when you left the Mac, or did not react for 5 minutes. The rest never does",
	Quiet: "Quiet hours", QuietSub: "What can wait makes no sound then and comes in the morning", NeverQuiet: "Never quiet: it may ring at any hour", From: "From", To: "To",
	Try: "Try it", TrySub: "See whether notifications come up", TryIt: "Send one", Tried: "Sent. Look at the top of the screen",
	Denied: "macOS does not show Shikigami’s notifications", DeniedSub: "Decisions can only reach you in Lark. Allow notifications in System Settings", DeniedIsland: "Decisions come on the island at the top of the screen for now. Allow notifications in System Settings",
	Away: func(app string) string { return "Use my " + app + " when I am away" }, AwaySub: "Decisions and faults go to your chat with yourself, when you left the Mac or did not react for 5 minutes. In Slack you can answer there. WeChat (File Transfer), DingTalk and Telegram (Saved Messages) only tell you: answer in the app. For WeChat your phone may not ring, and nothing goes out while it is signed out. What cannot be undone is only decided in the app",
	Allow:  "Allow…",
	Steady: "Always show the island", SteadySub: "A small mark stays at the top of the screen while nothing waits. Point at it to see what was sent today and who waits for you",
	Place: "Where the island is", PlaceSub: "Move it along the top edge when another tool sits at the notch", PlaceRight: "On the right, an open card covers the banners that macOS shows in that corner",
	Sides:  [3]string{"Top left", "Top center", "Top right"},
	Screen: "On which screen", ScreenSub: "Choose one, and it shows only there", ScreenGone: "Not connected, so it shows on all screens for now", AllScreens: "All screens",
	Stay: "Keep them on the screen", StaySub: "macOS moves them to Notification Center after a few seconds. With the alert style Persistent they stay until you act", OpenIt: "Open System Settings",
	Yes: "Agree", No: "Refuse", ViewRequest: "Click to view the request",
}

var notifyJa = Notify{
	Title:  "通知の設定",
	Decide: "判断してほしいこと", DecideSub: "セッションが返事を待っています。答えるまで残ります",
	Fault: "問題が起きたとき", FaultSub: "当番の停止、ログイン切れ、送信の失敗。同じことは 1 回だけ、直れば自動で消えます",
	FYI: "お知らせ", FYISub: "返事が来た、フォローが終わったなど。対応は不要です",
	How:  map[desk.How]string{desk.OnIsland: "画面上部の島", desk.Banner: "表示する", desk.List: "通知センターのみ", desk.Never: "なし"},
	Lark: "離席中は Lark に送る", LarkSub: "Mac を離れているとき、または 5 分反応がないとき、判断と問題だけを Lark に送ります",
	Quiet: "静かな時間", QuietSub: "急がないものは音を出さず、朝に知らせます", NeverQuiet: "静かな時間はありません。いつでも鳴ります", From: "開始", To: "終了",
	Try: "試す", TrySub: "通知が表示されるか確かめます", TryIt: "1 件送る", Tried: "送りました。画面の上を見てください",
	Denied: "macOS が式神の通知を許可していません", DeniedSub: "判断してほしいことは Lark にしか届きません。システム設定で許可してください", DeniedIsland: "判断してほしいことは、今は画面上部の島に表示します。システム設定で許可してください",
	Away: func(app string) string { return "離席中は自分の" + app + "に送る" }, AwaySub: "Mac を離れているとき、または 5 分反応がないとき、判断と問題を自分とのチャットに送ります。Slack ではそこで答えられます。WeChat（ファイル転送）、DingTalk、Telegram（保存したメッセージ）は知らせるだけなので、アプリで答えてください。WeChat ではスマホが鳴らないことがあり、ログアウト中は送れません。取り消せないことはアプリでだけ決められます",
	Allow:  "許可する…",
	Steady: "いつも表示する", SteadySub: "待っている用件がないときも、画面上部に小さな印を残します。ポインタを合わせると、今日の返信数と返信待ちが見えます",
	Place: "島の位置", PlaceSub: "ほかのノッチ用ツールと重なるときは、画面の上端に沿って横にずらせます", PlaceRight: "右にすると、開いたカードが右上のシステム通知に重なります",
	Sides:  [3]string{"上部の左", "上部の中央", "上部の右"},
	Screen: "表示する画面", ScreenSub: "1 つ選ぶと、その画面にだけ表示します", ScreenGone: "接続されていないため、今はすべての画面に表示します", AllScreens: "すべての画面",
	Stay: "画面に残す", StaySub: "macOS は数秒後に通知を通知センターへ移します。通知スタイルを「持続的」にすると、対応するまで残ります", OpenIt: "システム設定を開く",
	Yes: "承認", No: "却下", ViewRequest: "クリックして依頼を表示",
}

var notifyEs = Notify{
	Title:  "Notificaciones",
	Decide: "Decides tú", DecideSub: "Una sesión espera tu sí. Se queda hasta que respondas",
	Fault: "Algo falló", FaultSub: "La guardia se paró, caducó una sesión, no salió un mensaje. Se avisa una vez y se quita al arreglarse",
	FYI: "Para que lo sepas", FYISub: "Alguien respondió, terminó un seguimiento. No hay que hacer nada",
	How:  map[desk.How]string{desk.OnIsland: "Isla arriba", desk.Banner: "Mostrar", desk.List: "Solo en la lista", desk.Never: "No"},
	Lark: "Usar Lark si no estoy", LarkSub: "Las decisiones y los fallos van a Lark si dejaste el Mac o no reaccionas en 5 minutos. Lo demás, nunca",
	Quiet: "Horas de silencio", QuietSub: "Lo que puede esperar no suena y llega por la mañana", NeverQuiet: "Sin silencio: puede sonar a cualquier hora", From: "Desde", To: "Hasta",
	Try: "Probar", TrySub: "Comprueba si aparecen las notificaciones", TryIt: "Enviar una", Tried: "Enviada. Mira arriba en la pantalla",
	Denied: "macOS no muestra las notificaciones de Shikigami", DeniedSub: "Las decisiones solo te llegan por Lark. Permítelas en Ajustes del Sistema", DeniedIsland: "Por ahora las decisiones salen en la isla, arriba en la pantalla. Permite las notificaciones en Ajustes del Sistema",
	Away: func(app string) string { return "Usar mi " + app + " si no estoy" }, AwaySub: "Las decisiones y los fallos van a tu chat contigo mismo si dejaste el Mac o no reaccionas en 5 minutos. En Slack puedes contestar allí. WeChat (transferencia de archivos), DingTalk y Telegram (Mensajes guardados) solo avisan: contesta en la app. Con WeChat puede que el móvil no suene, y nada sale si está sin sesión. Lo que no se puede deshacer solo se decide en la app",
	Allow:  "Permitir…",
	Steady: "Mostrar siempre la isla", SteadySub: "Una pequeña marca queda arriba aunque nada espere. Pasa el puntero para ver lo enviado hoy y quién te espera",
	Place: "Dónde va la isla", PlaceSub: "Muévela por el borde superior si otra herramienta ocupa la muesca", PlaceRight: "A la derecha, una tarjeta abierta tapa los avisos que macOS muestra en esa esquina",
	Sides:  [3]string{"Arriba izq.", "Arriba centro", "Arriba dcha."},
	Screen: "En qué pantalla", ScreenSub: "Elige una y solo saldrá ahí", ScreenGone: "No está conectada: por ahora sale en todas", AllScreens: "Todas las pantallas",
	Stay: "Dejarlas en pantalla", StaySub: "macOS las pasa al centro de notificaciones a los pocos segundos. Con el estilo Permanente se quedan hasta que actúes", OpenIt: "Abrir Ajustes",
	Yes: "Aceptar", No: "Rechazar", ViewRequest: "Haz clic para ver la solicitud",
}
