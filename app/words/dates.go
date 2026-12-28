package words

import (
	"time"

	"github.com/egoist/mygo/i18n"
)

// Dates is what the first page says of the dates found in messages.
type Dates struct {
	Title, Switch, SwitchSub           string
	Why                                map[string]string
	Yes, No, Remove, Keep, Move, Undo  string
	Type, Tried, Moved, Yours, Waiting string
	Now                                func(when string) string
	Day                                func(time.Time) string
	Troubles                           map[string]string
	// List is the calendar and the list of reminders that the app makes.
	List                                             string
	AllowTitle, AllowSub, Allow, DeniedSub, Settings string
}

// Because says why it does not look now.
func (x Dates) Because(trouble string) string {
	if s := x.Troubles[trouble]; s != "" {
		return s
	}
	return x.Troubles["failed"]
}

var datesZh = Dates{
	List: "式神", AllowTitle: "写进日历和提醒事项", AllowSub: "有钟点的进日历，只有日期的进提醒事项，都放在单独的「式神」里。macOS 会问你两次", Allow: "允许",
	DeniedSub: "还没有权限，所以只记在这里。到系统设置的「隐私与安全性」里，把「日历」和「提醒事项」都给式神打开", Settings: "打开系统设置",
	Title: "日程", Switch: "从消息里认出日程", SwitchSub: "飞书和邮件里约好的时间、要交的东西，自动记下来",
	Why: map[string]string{"open": "还没说定", "time": "时间不清楚", "zone": "写了别的时区", "stranger": "不认识的人发来的", "cancelled": "对方说取消了", "moved": "对方想改时间"},
	Yes: "记下", No: "不用", Remove: "取消日程", Keep: "保留", Move: "改时间", Undo: "撤销",
	Type: "比如 周五下午三点", Tried: "没看懂这个时间，换个写法，比如「周五下午三点」", Moved: "改过时间", Yours: "你改过，之后不再动它", Waiting: "还没写进日历",
	Now: named("原来是 %s"), Day: func(t time.Time) string { return i18n.FormatDate("zh-Hans", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "Codex 的额度用完了，恢复以后接着看", "signin": "Codex 的登录过期了，重新登录后接着看", "unread": "有个地方这次没读到，过一会儿再试", "failed": "刚才没看成，过一会儿再试"},
}

var datesEn = Dates{
	List: "Shikigami", AllowTitle: "Write them into Calendar and Reminders", AllowSub: "Meetings go into Calendar, deadlines into Reminders, each into a list named Shikigami. macOS asks you twice", Allow: "Allow",
	DeniedSub: "There is no permission, so they are only kept here. In System Settings, Privacy & Security, turn on Calendars and Reminders for Shikigami", Settings: "Open System Settings",
	Title: "Dates", Switch: "Find dates in messages", SwitchSub: "Notes what was agreed on and what is due, from Lark and mail",
	Why: map[string]string{"open": "Not agreed yet", "time": "Time not clear", "zone": "Names another time zone", "stranger": "From somebody you do not know", "cancelled": "They called it off", "moved": "They want another time"},
	Yes: "Note it", No: "No", Remove: "Remove it", Keep: "Keep it", Move: "Move it", Undo: "Undo",
	Type: "e.g. Friday 3pm", Tried: "That time was not understood. Try something like “Friday 3pm”", Moved: "Moved", Yours: "You changed it, so it is left alone", Waiting: "Not in the calendar yet",
	Now: named("Was %s"), Day: func(t time.Time) string { return i18n.FormatDate("en", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "Your Codex usage limit is reached; it goes on once it resets", "signin": "Codex is signed out; it goes on once you sign in again", "unread": "One place could not be read; it tries again in a while", "failed": "That did not work; it tries again in a while"},
}

var datesJa = Dates{
	List: "式神", AllowTitle: "カレンダーとリマインダーに書き込む", AllowSub: "時刻のある予定はカレンダー、日付だけのものはリマインダーの、専用の「式神」に入ります。macOS が 2 回確認します", Allow: "許可する",
	DeniedSub: "許可がないため、ここにだけ記録しています。システム設定の「プライバシーとセキュリティ」で、カレンダーとリマインダーの両方を式神に許可してください", Settings: "システム設定を開く",
	Title: "予定", Switch: "メッセージから予定を見つける", SwitchSub: "Lark とメールで決まった日時や締め切りを自動で記録します",
	Why: map[string]string{"open": "まだ決まっていません", "time": "日時がはっきりしません", "zone": "別のタイムゾーンの記載あり", "stranger": "知らない人から", "cancelled": "相手が中止と言っています", "moved": "相手が日時を変えたいようです"},
	Yes: "記録する", No: "不要", Remove: "予定を取り消す", Keep: "残す", Move: "日時を変更", Undo: "元に戻す",
	Type: "例：金曜日の午後3時", Tried: "日時を読み取れませんでした。「金曜日の午後3時」のように書いてください", Moved: "日時を変更済み", Yours: "ご自身で変更したため、以後は触りません", Waiting: "カレンダーには未登録",
	Now: named("元は %s"), Day: func(t time.Time) string { return i18n.FormatDate("ja", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "Codex の利用上限に達しました。回復後に再開します", "signin": "Codex のログインが切れています。再ログイン後に再開します", "unread": "読めなかった場所があります。しばらくして再試行します", "failed": "うまくいきませんでした。しばらくして再試行します"},
}

var datesEs = Dates{
	List: "Shikigami", AllowTitle: "Escribirlas en Calendario y Recordatorios", AllowSub: "Las citas van a Calendario y los plazos a Recordatorios, en una lista propia llamada Shikigami. macOS te preguntará dos veces", Allow: "Permitir",
	DeniedSub: "No hay permiso, así que solo se guardan aquí. En Ajustes del Sistema, Privacidad y seguridad, activa Calendarios y Recordatorios para Shikigami", Settings: "Abrir Ajustes del Sistema",
	Title: "Fechas", Switch: "Buscar fechas en los mensajes", SwitchSub: "Anota lo acordado y lo que vence, de Lark y del correo",
	Why: map[string]string{"open": "Aún sin acordar", "time": "La hora no está clara", "zone": "Menciona otra zona horaria", "stranger": "De alguien que no conoces", "cancelled": "Dicen que se cancela", "moved": "Quieren cambiar la hora"},
	Yes: "Anotar", No: "No", Remove: "Quitarlo", Keep: "Mantener", Move: "Cambiar", Undo: "Deshacer",
	Type: "p. ej. viernes a las 3 de la tarde", Tried: "No se entendió la hora. Prueba con «viernes a las 3 de la tarde»", Moved: "Cambiado de hora", Yours: "Lo cambiaste tú, así que ya no se toca", Waiting: "Aún no está en el calendario",
	Now: named("Antes: %s"), Day: func(t time.Time) string { return i18n.FormatDate("es", t, i18n.DateOptions{Skeleton: "MMMEd"}) },
	Troubles: map[string]string{"quota": "Se agotó el límite de uso de Codex; seguirá cuando se renueve", "signin": "Codex cerró la sesión; seguirá cuando vuelvas a entrar", "unread": "No se pudo leer un sitio; lo intentará de nuevo en un rato", "failed": "No funcionó; lo intentará de nuevo en un rato"},
}
