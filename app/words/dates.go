package words

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/i18n"
)

// Dates is what the page of the dates found in messages says.
type Dates struct {
	Title, Switch, SwitchSub string
	// Reads says where it looks, once it is on.
	Reads                                   func(places []string) string
	Undo, Back, Gone, Moved, Yours, Waiting string
	Day                                     func(time.Time) string
	Troubles                                map[string]string
	// List is the calendar and the list of reminders that the app makes.
	List                                                       string
	AllowTitle, AllowSub, AllowFar, Allow, DeniedSub, Settings string
	// Far is the calendar in Lark, Mac the one of this Mac.
	Place, Far, Mac, FarSub, MacSub string
	// MacTitle and MacOwn are the switch that shows what stands in the calendars
	// of this Mac, MacShow the button for it, and MacLacks why it does not show.
	MacTitle, MacOwn, MacShow string
	MacLacks                  map[string]string
	// Stuck is why the one in Lark cannot be written.
	Stuck                                        map[string]string
	Recent, Clashes, YoursToMove, Noted, Invited string
	ClashAt                                      func(when string) string
	// ClashSub has an empty other for something in the user's own calendar.
	ClashSub func(title, other string, minutes int) string
}

// Because says why it does not look now.
func (x Dates) Because(trouble string) string {
	if s := x.Troubles[trouble]; s != "" {
		return s
	}
	return x.Troubles["failed"]
}

var datesZh = Dates{
	AllowFar: "只有日期的要写进提醒事项，macOS 日历里还没到的会搬到飞书。macOS 会问你两次",
	Place:    "写到哪里", Far: "飞书日历", Mac: "macOS 日历", FarSub: "飞书里单独的「式神」日历，只有你看得到。只有日期的仍进提醒事项", MacSub: "有钟点的进日历，只有日期的进提醒事项",
	Stuck:  map[string]string{"signin": "飞书登录过期了，先排着，重新登录后接着写", "scope": "飞书登录没有日历权限，先写在 macOS 日历。补上权限后再选一次飞书日历", "failed": "刚才没写成，过一会儿再试", "gone": "你删掉了飞书里的「式神」日历，新的先排着。再选一次飞书日历会重新建一个"},
	Recent: "最近记下的", Clashes: "撞期", YoursToMove: "你来挪", Noted: "知道了", Invited: "对方发过日程邀请，没有另写",
	ClashAt: func(when string) string { return when + " 两件事撞了" },
	ClashSub: func(title, other string, n int) string {
		if other == "" {
			return fmt.Sprintf("「%s」和你日历里的一场会重叠 %d 分钟", title, n)
		}
		return fmt.Sprintf("「%s」和「%s」重叠 %d 分钟", title, other, n)
	},
	List: "式神", AllowTitle: "写进日历和提醒事项", AllowSub: "有钟点的进日历，只有日期的进提醒事项，都放在单独的「式神」里。macOS 会问你两次", Allow: "允许",
	DeniedSub: "还没有权限，所以只记在这里。到系统设置的「隐私与安全性」里，把「日历」和「提醒事项」都给式神打开", Settings: "打开系统设置",
	MacTitle: "显示 Mac 日历里的安排", MacOwn: "只在这台 Mac 上读，只放在这一页。不给 AI，也不传到手机", MacShow: "显示 Mac 日历",
	MacLacks: map[string]string{"off": "你自己日历里的安排还没放进来", "unasked": "还差「日历」权限，点了以后 macOS 会问你", "denied": "macOS 没让式神看日历。到系统设置的「隐私与安全性 › 日历」里，把式神改成「完全访问」"},
	Title:    "日程", Switch: "从消息里认出日程", SwitchSub: "聊天和邮件里约好的时间、要交的东西、同事的休假，自动记下来",
	Reads: func(p []string) string {
		return "正在看：" + strings.Join(p, "、") + "。要加后来连上的，关掉再打开一次"
	},
	Undo: "撤销", Back: "恢复", Gone: "对方取消了，已去掉", Moved: "改过时间", Yours: "你改过，之后不再动它", Waiting: "还没写进日历",
	Day:      func(t time.Time) string { return i18n.FormatDate("zh-Hans", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "{AI} 的额度用完了，恢复以后接着看", "key": "{AI} 缺 key，设置里写着缺哪个。补上后接着看", "net": "{AI} 连不上它的服务器，检查网络和代理。过一会儿再试", "old": "{AI} 版本太旧{OLD}，升级后接着看", "start": "{AI} 打不开，或者没装", "model": "{AI} 现在的模型用不了，换一个后接着看", "signin": "{AI} 的登录过期了，重新登录后接着看", "unread": "有个地方这次没读到，过一会儿再试", "failed": "刚才没看成，过一会儿再试"},
}

var datesEn = Dates{
	AllowFar: "Deadlines go into Reminders, and what is still ahead in the macOS calendar moves to Lark. macOS will ask you twice",
	Place:    "Where they go", Far: "Lark", Mac: "macOS", FarSub: "A calendar of its own in Lark, named Shikigami, that only you can see. What has only a day still goes into Reminders", MacSub: "Meetings go into Calendar, deadlines into Reminders",
	Stuck:  map[string]string{"signin": "Lark has signed you out. They wait, and go on once you sign in again", "scope": "Your Lark login may not write calendars, so they go into the macOS calendar. Choose Lark again once it may", "failed": "That did not work. It tries again in a while", "gone": "You deleted the Shikigami calendar in Lark, so new ones wait. Choose Lark again to make another"},
	Recent: "Noted lately", Clashes: "Two things at once", YoursToMove: "Yours to move", Noted: "Got it", Invited: "They sent an invitation, so it was not written twice",
	ClashAt: func(when string) string { return when + ": two things at once" },
	ClashSub: func(title, other string, n int) string {
		if other == "" {
			return fmt.Sprintf("“%s” overlaps by %d minutes with a meeting in your calendar", title, n)
		}
		return fmt.Sprintf("“%s” and “%s” overlap by %d minutes", title, other, n)
	},
	List: "Shikigami", AllowTitle: "Write them into Calendar and Reminders", AllowSub: "Meetings go into Calendar, deadlines into Reminders, each into a list named Shikigami. macOS asks you twice", Allow: "Allow",
	DeniedSub: "There is no permission, so they are only kept here. In System Settings, Privacy & Security, turn on Calendars and Reminders for Shikigami", Settings: "Open System Settings",
	MacTitle: "Show what is in your Mac calendars", MacOwn: "Read on this Mac only and shown on this page only. No AI and no phone gets it", MacShow: "Show Mac calendars",
	MacLacks: map[string]string{"off": "What is in your own calendar does not show here yet", "unasked": "Access to Calendar is missing. macOS asks you after the click", "denied": "macOS does not let Shikigami see your calendars. Give it full access in System Settings under Privacy & Security › Calendars"},
	Title:    "Dates", Switch: "Find dates in messages", SwitchSub: "Notes what was agreed on, what is due and when colleagues are on leave, from chats and mail",
	Reads: func(p []string) string {
		return "Looks at " + strings.Join(p, ", ") + ". To add an app you connected later, turn it off and on"
	},
	Undo: "Undo", Back: "Bring back", Gone: "They called it off, removed", Moved: "Moved", Yours: "You changed it, so it is left alone", Waiting: "Not in the calendar yet",
	Day:      func(t time.Time) string { return i18n.FormatDate("en", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "Your {AI} usage limit is reached; it goes on once it resets", "key": "{AI} has no key; the settings say which one is missing. It goes on once it is there", "net": "{AI} cannot reach its server. Check the network and the proxy; it tries again in a while", "old": "{AI} is too old{OLD}; it goes on once it is upgraded", "start": "{AI} does not start or is not installed", "model": "{AI} cannot use its current model; it goes on once you pick another", "signin": "{AI} is signed out; it goes on once you sign in again", "unread": "One place could not be read; it tries again in a while", "failed": "That did not work; it tries again in a while"},
}

var datesJa = Dates{
	AllowFar: "日付だけのものはリマインダーに入れ、macOS のカレンダーにあるこれからの予定は Lark に移します。macOS が 2 回確認します",
	Place:    "書き込み先", Far: "Lark", Mac: "macOS", FarSub: "Lark の専用カレンダー「式神」です。見られるのは自分だけです。日付だけのものはリマインダーに入ります", MacSub: "時刻のあるものはカレンダー、日付だけのものはリマインダーに入ります",
	Stuck:  map[string]string{"signin": "Lark のログインが切れています。再ログインするまで待ちます", "scope": "Lark のログインにカレンダーの権限がないため、macOS のカレンダーに書いています。権限を追加してから、もう一度 Lark を選んでください", "failed": "書き込めませんでした。しばらくして再試行します", "gone": "Lark の「式神」カレンダーが削除されたため、新しい予定は待機中です。もう一度 Lark を選ぶと作り直します"},
	Recent: "最近記録したもの", Clashes: "予定の重なり", YoursToMove: "調整が必要", Noted: "確認した", Invited: "相手から招待が届いているため、二重には書いていません",
	ClashAt: func(when string) string { return when + " の予定が重なっています" },
	ClashSub: func(title, other string, n int) string {
		if other == "" {
			return fmt.Sprintf("「%s」がカレンダーの予定と %d 分重なっています", title, n)
		}
		return fmt.Sprintf("「%s」と「%s」が %d 分重なっています", title, other, n)
	},
	List: "式神", AllowTitle: "カレンダーとリマインダーに書き込む", AllowSub: "時刻のある予定はカレンダー、日付だけのものはリマインダーの、専用の「式神」に入ります。macOS が 2 回確認します", Allow: "許可する",
	DeniedSub: "許可がないため、ここにだけ記録しています。システム設定の「プライバシーとセキュリティ」で、カレンダーとリマインダーの両方を式神に許可してください", Settings: "システム設定を開く",
	MacTitle: "Mac のカレンダーの予定を表示", MacOwn: "この Mac の中だけで読み、このページにだけ出します。AI にもスマホにも渡しません", MacShow: "Mac のカレンダーを表示",
	MacLacks: map[string]string{"off": "自分のカレンダーの予定はまだ出ていません", "unasked": "「カレンダー」の許可がまだです。押すと macOS が確認します", "denied": "式神はカレンダーを見られません。システム設定の「プライバシーとセキュリティ › カレンダー」で、式神を「フルアクセス」にしてください"},
	Title:    "予定", Switch: "メッセージから予定を見つける", Reads: func(p []string) string {
		return "確認中: " + strings.Join(p, "、") + "。あとからつないだアプリは、いったんオフにしてオンにすると加わります"
	},
	SwitchSub: "チャットとメールで決まった日時や締め切り、同僚の休暇を自動で記録します",
	Undo:      "元に戻す", Back: "戻す", Gone: "相手が中止したため削除しました", Moved: "日時を変更済み", Yours: "ご自身で変更したため、以後は触りません", Waiting: "カレンダーには未登録",
	Day:      func(t time.Time) string { return i18n.FormatDate("ja", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "{AI} の利用上限に達しました。回復後に再開します", "key": "{AI} のキーがありません。足りないものは設定で確認できます。追加後に再開します", "net": "{AI} がサーバーに接続できません。ネットワークとプロキシを確認してください。しばらくして再試行します", "old": "{AI} が古すぎます{OLD}。更新後に再開します", "start": "{AI} を起動できないか、入っていません", "model": "{AI} の今のモデルが使えません。別のモデルに変えると再開します", "signin": "{AI} のログインが切れています。再ログイン後に再開します", "unread": "読めなかった場所があります。しばらくして再試行します", "failed": "うまくいきませんでした。しばらくして再試行します"},
}

var datesEs = Dates{
	AllowFar: "Los plazos van a Recordatorios y lo pendiente del calendario de macOS pasa a Lark. macOS te preguntará dos veces",
	Place:    "Dónde se escriben", Far: "Lark", Mac: "macOS", FarSub: "Un calendario propio en Lark, llamado Shikigami, que solo ves tú. Lo que solo tiene día va a Recordatorios", MacSub: "Las citas van a Calendario y los plazos a Recordatorios",
	Stuck:  map[string]string{"signin": "Lark cerró tu sesión. Quedan en espera hasta que vuelvas a entrar", "scope": "Tu sesión de Lark no puede escribir calendarios, así que van al de macOS. Elige Lark otra vez cuando pueda", "failed": "No funcionó; lo intentará de nuevo en un rato", "gone": "Borraste el calendario Shikigami de Lark y lo nuevo queda en espera. Elige Lark otra vez para crear otro"},
	Recent: "Lo último anotado", Clashes: "Coincidencias", YoursToMove: "Decides tú", Noted: "Entendido", Invited: "Te enviaron una invitación, así que no se repite",
	ClashAt: func(when string) string { return when + ": dos cosas a la vez" },
	ClashSub: func(title, other string, n int) string {
		if other == "" {
			return fmt.Sprintf("«%s» coincide %d minutos con una reunión de tu calendario", title, n)
		}
		return fmt.Sprintf("«%s» y «%s» coinciden %d minutos", title, other, n)
	},
	List: "Shikigami", AllowTitle: "Escribirlas en Calendario y Recordatorios", AllowSub: "Las citas van a Calendario y los plazos a Recordatorios, en una lista propia llamada Shikigami. macOS te preguntará dos veces", Allow: "Permitir",
	DeniedSub: "No hay permiso, así que solo se guardan aquí. En Ajustes del Sistema, Privacidad y seguridad, activa Calendarios y Recordatorios para Shikigami", Settings: "Abrir Ajustes del Sistema",
	MacTitle: "Mostrar lo que hay en los calendarios del Mac", MacOwn: "Se lee solo en este Mac y sale solo en esta página. No lo recibe ninguna IA ni el móvil", MacShow: "Mostrar los calendarios",
	MacLacks: map[string]string{"off": "Lo de tu propio calendario aún no sale aquí", "unasked": "Falta el permiso de Calendario. Al pulsar, macOS te preguntará", "denied": "macOS no deja que Shikigami vea tus calendarios. Dale acceso completo en Ajustes del Sistema, en Privacidad y seguridad › Calendarios"},
	Title:    "Fechas", Switch: "Buscar fechas en los mensajes", SwitchSub: "Anota lo acordado, lo que vence y las vacaciones de tus compañeros, de los chats y del correo",
	Reads: func(p []string) string {
		return "Mira en " + strings.Join(p, ", ") + ". Para añadir una aplicación conectada después, apágalo y enciéndelo"
	},
	Undo: "Deshacer", Back: "Recuperar", Gone: "La cancelaron, ya no está", Moved: "Cambiado de hora", Yours: "Lo cambiaste tú, así que ya no se toca", Waiting: "Aún no está en el calendario",
	Day:      func(t time.Time) string { return i18n.FormatDate("es", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "Se agotó el límite de uso de {AI}; seguirá cuando se renueve", "key": "A {AI} le falta la clave; los ajustes dicen cuál. Seguirá cuando la pongas", "net": "{AI} no llega a su servidor. Revisa la red y el proxy; lo intentará de nuevo en un rato", "old": "{AI} es demasiado antiguo{OLD}; seguirá cuando lo actualices", "start": "{AI} no arranca o no está instalado", "model": "{AI} no puede usar su modelo actual; seguirá cuando elijas otro", "signin": "{AI} cerró la sesión; seguirá cuando vuelvas a entrar", "unread": "No se pudo leer un sitio; lo intentará de nuevo en un rato", "failed": "No funcionó; lo intentará de nuevo en un rato"},
}
