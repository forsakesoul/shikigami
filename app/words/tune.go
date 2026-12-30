package words

import "time"

// Tune is how one chat is answered: Item opens it, Most is the number of
// messages an hour, None without one, Full when they are used up until then,
// and Risk what WeChat may do about more than ten.
type Tune struct {
	Item, Most, None, Counts, Risk string
	Title                          func(name string) string
	Full                           func(until time.Time) string
}

var tuneZh = Tune{
	Item: "怎么回…", Title: named("怎么回「%s」"), Most: "一小时最多发几条", None: "不限",
	Counts: "只数真正发出去的。到了上限先停，有空位再接着回。",
	Full: func(t time.Time) string {
		return "只数真正发出去的。到上限了，" + clock(t) + " 接着回。"
	},
	Risk: "超过 10 条，微信更容易判定是自动发送，账号可能被限制或封禁。",
}

var tuneEn = Tune{
	Item: "How to reply…", Title: named("Replies in “%s”"), Most: "Messages an hour at most", None: "No limit",
	Counts: "Only what was really sent counts. At the limit it pauses and goes on once there is room.",
	Full: func(t time.Time) string {
		return "Only what was really sent counts. The limit is reached, it goes on at " + clock(t) + "."
	},
	Risk: "Above 10, WeChat is more likely to take it for automatic sending and may restrict or ban the account.",
}

var tuneJa = Tune{
	Item: "返信のしかた…", Title: named("「%s」への返信のしかた"), Most: "1 時間に送る件数の上限", None: "上限なし",
	Counts: "実際に送った分だけ数えます。上限に達すると止まり、空きができると再開します。",
	Full: func(t time.Time) string {
		return "実際に送った分だけ数えます。上限に達したため、" + clock(t) + " に再開します。"
	},
	Risk: "10 件を超えると、WeChat に自動送信と判断されやすくなり、アカウントが制限または停止されるおそれがあります。",
}

var tuneEs = Tune{
	Item: "Cómo responder…", Title: named("Respuestas en «%s»"), Most: "Máximo de mensajes por hora", None: "Sin límite",
	Counts: "Solo cuenta lo que de verdad se envió. Al llegar al límite se detiene y sigue cuando hay hueco.",
	Full: func(t time.Time) string {
		return "Solo cuenta lo que de verdad se envió. Se llegó al límite, sigue a las " + clock(t) + "."
	},
	Risk: "Con más de 10, es más fácil que WeChat lo tome por envío automático y restrinja o bloquee la cuenta.",
}
