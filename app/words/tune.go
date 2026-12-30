package words

import (
	"strconv"
	"time"
)

// Tune is how one chat is answered: Item opens it. Careful, Normal and Casual
// are the levels, each with what it does, the numbers with the most messages an
// hour (0: no limit). Always holds for all of them. Fine opens the rest: Most is the number of
// messages an hour, None without one, Full when they are used up until then,
// and Risk what WeChat may do about more than ten.
type Tune struct {
	Item, Most, None, Counts, Risk string
	Careful, CarefulSub            string
	Normal, Casual, Fine, Always   string
	NormalSub, CasualSub           func(most int) string
	Title                          func(name string) string
	Full                           func(until time.Time) string
}

var tuneZh = Tune{
	Careful: "谨慎", CarefulSub: "每条先给你看，你点了才发",
	Normal: "正常（默认）", NormalSub: func(n int) string {
		if n == 0 {
			return "有把握的直接回。你说了话，停 5 分钟"
		}
		return "有把握的直接回，一小时最多 " + strconv.Itoa(n) + " 条。你说了话，停 5 分钟"
	},
	Casual: "闲聊群", CasualSub: func(n int) string {
		return "没人问也会偶尔接一句，一小时最多 " + strconv.Itoa(n) + " 条。你说了话，停 2 分钟"
	},
	Fine: "细调", Always: "每一档都一样：钱、权限和承诺先问你，认真问是不是 AI 在回也不否认。",
	Item: "怎么回…", Title: named("怎么回「%s」"), Most: "一小时最多发几条", None: "不限",
	Counts: "只数真正发出去的。到了上限先停，有空位再接着回。",
	Full: func(t time.Time) string {
		return "只数真正发出去的。到上限了，" + clock(t) + " 接着回。"
	},
	Risk: "超过 10 条，微信更容易判定是自动发送，账号可能被限制或封禁。",
}

var tuneEn = Tune{
	Careful: "Careful", CarefulSub: "You see every message first. It goes out when you say so",
	Normal: "Normal (default)", NormalSub: func(n int) string {
		if n == 0 {
			return "Answers what it is sure of. Quiet for 5 minutes after you write"
		}
		return "Answers what it is sure of, at most " + strconv.Itoa(n) + " an hour. Quiet for 5 minutes after you write"
	},
	Casual: "Small talk", CasualSub: func(n int) string {
		return "Also joins in now and then unasked, at most " + strconv.Itoa(n) + " an hour. Quiet for 2 minutes after you write"
	},
	Fine: "Fine-tune", Always: "The same for all: money, access and promises need you first, and it never denies being an AI when seriously asked.",
	Item: "How to reply…", Title: named("Replies in “%s”"), Most: "Messages an hour at most", None: "No limit",
	Counts: "Only what was really sent counts. At the limit it pauses and goes on once there is room.",
	Full: func(t time.Time) string {
		return "Only what was really sent counts. The limit is reached, it goes on at " + clock(t) + "."
	},
	Risk: "Above 10, WeChat is more likely to take it for automatic sending and may restrict or ban the account.",
}

var tuneJa = Tune{
	Careful: "慎重", CarefulSub: "すべて先にあなたに見せ、承認後に送信",
	Normal: "標準（既定）", NormalSub: func(n int) string {
		if n == 0 {
			return "確かなことはすぐ返信。あなたが書くと 5 分間待機"
		}
		return "確かなことはすぐ返信、1 時間に最大 " + strconv.Itoa(n) + " 件。あなたが書くと 5 分間待機"
	},
	Casual: "雑談", CasualSub: func(n int) string {
		return "聞かれなくても時々ひとこと参加、1 時間に最大 " + strconv.Itoa(n) + " 件。あなたが書くと 2 分間待機"
	},
	Fine: "細かく設定", Always: "どれを選んでも、お金・権限・約束は先に確認します。AI かどうか真剣に聞かれたら否定しません。",
	Item: "返信のしかた…", Title: named("「%s」への返信のしかた"), Most: "1 時間に送る件数の上限", None: "上限なし",
	Counts: "実際に送った分だけ数えます。上限に達すると止まり、空きができると再開します。",
	Full: func(t time.Time) string {
		return "実際に送った分だけ数えます。上限に達したため、" + clock(t) + " に再開します。"
	},
	Risk: "10 件を超えると、WeChat に自動送信と判断されやすくなり、アカウントが制限または停止されるおそれがあります。",
}

var tuneEs = Tune{
	Careful: "Con cuidado", CarefulSub: "Ves cada mensaje antes. Sale cuando tú lo dices",
	Normal: "Normal (por defecto)", NormalSub: func(n int) string {
		if n == 0 {
			return "Responde lo que tiene claro. Calla 5 minutos después de que escribas"
		}
		return "Responde lo que tiene claro, máximo " + strconv.Itoa(n) + " por hora. Calla 5 minutos después de que escribas"
	},
	Casual: "Charla", CasualSub: func(n int) string {
		return "También comenta algo de vez en cuando, máximo " + strconv.Itoa(n) + " por hora. Calla 2 minutos después de que escribas"
	},
	Fine: "Ajustes finos", Always: "Siempre igual: dinero, accesos y promesas pasan antes por ti, y nunca niega ser una IA si se lo preguntan en serio.",
	Item: "Cómo responder…", Title: named("Respuestas en «%s»"), Most: "Máximo de mensajes por hora", None: "Sin límite",
	Counts: "Solo cuenta lo que de verdad se envió. Al llegar al límite se detiene y sigue cuando hay hueco.",
	Full: func(t time.Time) string {
		return "Solo cuenta lo que de verdad se envió. Se llegó al límite, sigue a las " + clock(t) + "."
	},
	Risk: "Con más de 10, es más fácil que WeChat lo tome por envío automático y restrinja o bloquee la cuenta.",
}
