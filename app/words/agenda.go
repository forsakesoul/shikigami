package words

import (
	"fmt"
	"time"

	"github.com/egoist/mygo/i18n"
)

// Agenda is what the week and the day of the page of dates say.
type Agenda struct {
	Kind, Week, Day, Today, Back, On, AllDay string
	// Look is the button for colleagues, Add the field to name one.
	Look, Add  string
	Drop, Show func(name string) string
	// Ask and Asked are a question to somebody, before and after.
	Ask, Asked, By, Away func(name string) string
	Weekday              func(time.Time) string
	Span                 func(from, to time.Time) string
	// Then is what happens at the time, Repeats what a change does to all later
	// times, and NoMore the button that ends them.
	Then, Repeats, NoMore string
	// Colon stands between a name and what it is about.
	Colon string
	// Theirs says where an entry of the calendar is changed.
	Theirs, Untitled, Taken string
	// Else are the questions on other days.
	Else string
	// Nothing is a day without anything.
	Nothing string
	// OnMac is said below it where the calendars of the Mac do not show.
	OnMac string
	// Why says why the calendar was not read; Unseen why that of a colleague is
	// not there, and Blank that nothing stands in it.
	Why    map[string]string
	Unread map[string]string
	Unseen map[string]string
	Blank  string
	More   func(n int) string
	// Grant is the button that asks for the permission that is missing.
	Grant string
}

// Missing says which calendars of the user are not here.
func (x Agenda) Missing(which []string) (out []string) {
	for _, w := range which {
		out = append(out, x.Unread[w])
	}
	return out
}

// Because says why the calendar was not read this time.
func (x Agenda) Because(why string) string {
	if s := x.Why[why]; s != "" || why == "" {
		return s
	}
	return x.Why["failed"]
}

// Hidden says why nothing of a colleague is seen.
func (x Agenda) Hidden(why string) string {
	if s := x.Unseen[why]; s != "" || why == "" {
		return s
	}
	return x.Unseen["failed"]
}

func weekday(lang string) func(time.Time) string {
	return func(t time.Time) string { return i18n.FormatDate(lang, t, i18n.DateOptions{Skeleton: "E"}) }
}

func span(lang string) func(from, to time.Time) string {
	return func(from, to time.Time) string {
		day := func(t time.Time) string { return i18n.FormatDate(lang, t, i18n.DateOptions{Skeleton: "MMMd"}) }
		return day(from) + " – " + day(to)
	}
}

var agendaZh = Agenda{
	Kind: "按周或按天看", Week: "周", Day: "日", Today: "今天", Back: "往前", On: "往后", AllDay: "整天",
	Look: "看同事", Add: "加一位同事…", Drop: func(n string) string { return "不再看 " + n }, Show: func(n string) string { return "看 " + n + " 的忙闲" },
	Ask: func(n string) string { return "问" + n }, Asked: func(n string) string { return "问过" + n + "了" }, By: func(n string) string { return n + "发起" }, Away: func(n string) string { return n + " 休假" },
	Weekday: weekday("zh-Hans"), Span: span("zh-Hans"),
	Then: "到点先看聊天，对方已经说了就不再问，把结果记在这里", Repeats: "改时间会连后面每一次一起改", NoMore: "以后都不问",
	Theirs: "要改时间，去原来的日历里改", Colon: "：", Untitled: "没写标题", Taken: "忙", Else: "别的日子要问的", Nothing: "这天没有安排", OnMac: "Mac 日历里的安排只在 Mac 上看得到",
	Why:    map[string]string{"mac": "你的日历、认出来的日程和同事的休假只在 Mac 上看得到，这里只有要问的事", "signin": "飞书登录过期了，你自己的日程这次没读到。重新登录后会显示", "scope": "飞书登录没有日历权限，看不到你自己的日程", "failed": "你自己的日程刚才没读到，过一会儿再试"},
	Unread: map[string]string{"google": "绑到飞书的 Google 日历读不到，这里没有它们的日程", "exchange": "绑到飞书的 Exchange 日历读不到，这里没有它们的日程", "some": "你有的日历刚才没读到，这里可能不全"},
	Unseen: map[string]string{"left": "已经离职", "hidden": "对方没有对你开放日历", "scope": "飞书登录没有日历权限", "signin": "登录过期了，没读到", "none": "这个软件没有日历可看", "failed": "刚才没读到"},
	Blank:  "日历上没写安排，不一定有空", More: func(n int) string { return fmt.Sprintf("还有 %d 件", n) },
	Grant: "去授权",
}

var agendaEn = Agenda{
	Kind: "By week or by day", Week: "Week", Day: "Day", Today: "Today", Back: "Earlier", On: "Later", AllDay: "All day",
	Look: "Colleagues", Add: "Add a colleague…", Drop: func(n string) string { return "Stop showing " + n }, Show: func(n string) string { return "Show when " + n + " is busy" },
	Ask: func(n string) string { return "Ask " + n }, Asked: func(n string) string { return "Asked " + n }, By: func(n string) string { return "by " + n }, Away: func(n string) string { return n + " on leave" },
	Weekday: weekday("en"), Span: span("en"),
	Then: "It looks at the chat first, does not ask if they have said it already, and notes the outcome here", Repeats: "Another time counts for all later ones too", NoMore: "Never ask again",
	Theirs: "To change it, use the calendar it is in", Colon: ": ", Untitled: "No title", Taken: "Busy", Else: "To ask on other days", Nothing: "Nothing on this day", OnMac: "What is in your Mac calendars shows on the Mac only",
	Why:    map[string]string{"mac": "Your calendar, the dates found in messages and colleagues on leave show on the Mac only. Here is what will be asked", "signin": "Lark has signed you out, so your own calendar was not read. It shows once you sign in again", "scope": "Your Lark login may not read calendars, so your own is not here", "failed": "Your own calendar could not be read just now; it tries again in a while"},
	Unread: map[string]string{"google": "Lark does not give out the Google calendars linked to it, so what is in them is not here", "exchange": "Lark does not give out the Exchange calendars linked to it, so what is in them is not here", "some": "Some of your calendars could not be read just now, so something may be missing here"},
	Unseen: map[string]string{"left": "Has left the company", "hidden": "Their calendar is not open to you", "scope": "Your Lark login may not read calendars", "signin": "Signed out, so it was not read", "none": "That app has no calendar to look at", "failed": "Could not be read just now"},
	Blank:  "Nothing in their calendar, which does not mean they are free", More: func(n int) string { return fmt.Sprintf("%d more", n) },
	Grant: "Allow it",
}

var agendaJa = Agenda{
	Kind: "週または日で見る", Week: "週", Day: "日", Today: "今日", Back: "前へ", On: "次へ", AllDay: "終日",
	Look: "同僚を見る", Add: "同僚を追加…", Drop: func(n string) string { return n + "を表示しない" }, Show: func(n string) string { return n + "の空き状況を見る" },
	Ask: func(n string) string { return n + "に確認" }, Asked: func(n string) string { return n + "に確認済み" }, By: func(n string) string { return n + "が主催" }, Away: func(n string) string { return n + " 休暇" },
	Weekday: weekday("ja"), Span: span("ja"),
	Then: "時間になったら先に会話を確認し、すでに返事があれば聞きません。結果はここに残します", Repeats: "時刻を変えると、以降の回もすべて変わります", NoMore: "今後は聞かない",
	Theirs: "変更は元のカレンダーで行ってください", Colon: "：", Untitled: "タイトルなし", Taken: "予定あり", Else: "ほかの日に聞くこと", Nothing: "この日の予定はありません", OnMac: "Mac のカレンダーの予定は Mac でだけ見られます",
	Why:    map[string]string{"mac": "カレンダー、見つけた予定、同僚の休暇は Mac でだけ見られます。ここには聞くことだけが出ます", "signin": "Lark のログインが切れているため、自分の予定を読めませんでした。再ログインすると表示されます", "scope": "Lark のログインにカレンダーの権限がないため、自分の予定は表示できません", "failed": "自分の予定を読めませんでした。しばらくして再試行します"},
	Unread: map[string]string{"google": "Lark に連携した Google カレンダーは読み取れないため、その予定はここに出ません", "exchange": "Lark に連携した Exchange カレンダーは読み取れないため、その予定はここに出ません", "some": "読めなかったカレンダーがあるため、抜けている予定があるかもしれません"},
	Unseen: map[string]string{"left": "退職しています", "hidden": "カレンダーが公開されていません", "scope": "Lark のログインにカレンダーの権限がありません", "signin": "ログインが切れていて読めませんでした", "none": "このアプリには見られるカレンダーがありません", "failed": "読めませんでした"},
	Blank:  "カレンダーに予定はありませんが、空いているとは限りません", More: func(n int) string { return fmt.Sprintf("ほか %d 件", n) },
	Grant: "許可する",
}

var agendaEs = Agenda{
	Kind: "Por semana o por día", Week: "Semana", Day: "Día", Today: "Hoy", Back: "Antes", On: "Después", AllDay: "Todo el día",
	Look: "Compañeros", Add: "Añadir a alguien…", Drop: func(n string) string { return "Dejar de mostrar a " + n }, Show: func(n string) string { return "Ver cuándo está ocupado: " + n },
	Ask: func(n string) string { return "Preguntar a " + n }, Asked: func(n string) string { return "Preguntado: " + n }, By: func(n string) string { return "de " + n }, Away: func(n string) string { return n + ", de vacaciones" },
	Weekday: weekday("es"), Span: span("es"),
	Then: "Mira antes el chat, no pregunta si ya lo han dicho y deja aquí el resultado", Repeats: "Cambiar la hora vale también para las siguientes", NoMore: "No preguntar más",
	Theirs: "Para cambiarlo, usa el calendario donde está", Colon: ": ", Untitled: "Sin título", Taken: "Ocupado", Else: "Preguntas de otros días", Nothing: "Nada este día", OnMac: "Lo de los calendarios del Mac solo se ve en el Mac",
	Why:    map[string]string{"mac": "Tu calendario, las fechas encontradas y las vacaciones de otros solo se ven en el Mac. Aquí está lo que se va a preguntar", "signin": "Lark cerró tu sesión y no se leyó tu calendario. Aparecerá cuando vuelvas a entrar", "scope": "Tu sesión de Lark no puede leer calendarios, así que el tuyo no está aquí", "failed": "No se pudo leer tu calendario; lo intentará de nuevo en un rato"},
	Unread: map[string]string{"google": "Lark no deja leer los calendarios de Google vinculados, así que lo que hay en ellos no está aquí", "exchange": "Lark no deja leer los calendarios de Exchange vinculados, así que lo que hay en ellos no está aquí", "some": "Algunos de tus calendarios no se pudieron leer ahora; puede que falte algo aquí"},
	Unseen: map[string]string{"left": "Ya no está en la empresa", "hidden": "No te deja ver su calendario", "scope": "Tu sesión de Lark no puede leer calendarios", "signin": "Sesión cerrada, no se leyó", "none": "Esa aplicación no tiene calendario que ver", "failed": "No se pudo leer ahora"},
	Blank:  "Su calendario está vacío, pero eso no quiere decir que tenga tiempo", More: func(n int) string { return fmt.Sprintf("%d más", n) },
	Grant: "Permitirlo",
}
