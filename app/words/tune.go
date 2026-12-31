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
	Speak                          Speak
	Full                           func(until time.Time) string
}

// Speak is how the user writes in one chat. Gets says what the parts are: This,
// for a group or for a person, or Usual, and Wants. The Subs stand under Item
// on the panel. Marked is for a chat where messages carry the AI mark.
type Speak struct {
	Item, Gets, Usual, NoUsual, Marked, None, Long  string
	SubOwn, SubUsual, SubMarked                     string
	Edit, Write, Save, Cancel, Before, Back, Return string
	This, Wants                                     [2]string // a person, a group
	Hint, WantsHint                                 string
}

var speakZh = Speak{
	Item: "在这里怎么说话", Gets: "AI 在这里写消息时，拿到的就是下面这些。",
	Usual: "你平时的写法", NoUsual: "你还没写过平时怎么说话，AI 按一般的写法来。",
	Marked: "这里的消息带 AI 标记，所以 AI 不学你的口气。", None: "没有", Long: "太长了，AI 收不全。最多约 200 个字。",
	SubOwn: "按这里单独的写法", SubUsual: "按你平时的写法", SubMarked: "带 AI 标记，不学你的口气",
	Edit: "改", Write: "给这里单独写一份", Save: "保存", Cancel: "取消", Before: "退回上一版", Back: "改回按平时的", Return: "返回",
	This: [2]string{"跟这个人单独的写法", "这个群单独的写法"}, Wants: [2]string{"你对这个聊天的要求", "你对这个群的要求"},
	Hint: "平时多长、一次发几条、标点怎么用。放两三句你真发过的，比形容更管用。有了这份，你平时的写法就不再带到这里。", WantsHint: "比如：开玩笑可以接一句，别聊价格",
}

var speakEn = Speak{
	Item: "How you write here", Gets: "This is what an AI gets when it writes here.",
	Usual: "How you usually write", NoUsual: "You have not noted how you usually write. The AI writes plainly.",
	Marked: "Messages here carry the AI mark, so the AI does not write in your voice.", None: "Nothing", Long: "Too long to reach the AI whole. At most about 600 letters.",
	SubOwn: "In a way of its own", SubUsual: "As you usually write", SubMarked: "With the AI mark, not in your voice",
	Edit: "Edit", Write: "Write one for this chat", Save: "Save", Cancel: "Cancel", Before: "Previous version", Back: "Use the usual one", Return: "Back",
	This: [2]string{"How you write to this person", "How you write in this group"}, Wants: [2]string{"What you want in this chat", "What you want in this group"},
	Hint: "How long, how many messages at a time, which punctuation. Two or three lines you really sent say more than a description. With this, how you usually write no longer goes here.", WantsHint: "Such as: joke back, but do not talk about prices",
}

var speakJa = Speak{
	Item: "ここでの話し方", Gets: "AI がここで書くときに受け取るのは、次の内容です。",
	Usual: "普段の書き方", NoUsual: "普段の書き方のメモはまだありません。AI は一般的な書き方をします。",
	Marked: "ここのメッセージには AI の印が付くため、AI はあなたの口調をまねません。", None: "なし", Long: "長すぎて AI に全部は届きません。約 200 文字までです。",
	SubOwn: "ここだけの書き方", SubUsual: "普段の書き方", SubMarked: "AI の印付き。口調はまねません",
	Edit: "編集", Write: "ここだけの書き方を書く", Save: "保存する", Cancel: "キャンセル", Before: "前の版に戻す", Back: "普段の書き方に戻す", Return: "戻る",
	This: [2]string{"この人への書き方", "このグループでの書き方"}, Wants: [2]string{"このチャットへの要望", "このグループへの要望"},
	Hint: "長さ、一度に送る数、句読点など。実際に送った文を 2、3 個入れると、説明より伝わります。これがあると、普段の書き方はここでは使いません。", WantsHint: "例：冗談には一言返す。値段の話はしない",
}

var speakEs = Speak{
	Item: "Cómo escribes aquí", Gets: "Esto es lo que recibe una IA cuando escribe aquí.",
	Usual: "Cómo escribes normalmente", NoUsual: "Aún no has anotado cómo escribes. La IA escribe de forma neutra.",
	Marked: "Los mensajes de aquí llevan la marca de IA, así que la IA no imita tu forma de escribir.", None: "Nada", Long: "Demasiado largo para que la IA lo reciba entero. Unas 600 letras como máximo.",
	SubOwn: "De una forma propia", SubUsual: "Como escribes normalmente", SubMarked: "Con la marca de IA, sin imitarte",
	Edit: "Editar", Write: "Escribir una para este chat", Save: "Guardar", Cancel: "Cancelar", Before: "Versión anterior", Back: "Usar la normal", Return: "Volver",
	This: [2]string{"Cómo escribes a esta persona", "Cómo escribes en este grupo"}, Wants: [2]string{"Lo que quieres en este chat", "Lo que quieres en este grupo"},
	Hint: "Qué largo, cuántos mensajes seguidos, qué puntuación. Dos o tres frases que enviaste de verdad dicen más que una descripción. Con esto, tu forma normal ya no se usa aquí.", WantsHint: "Por ejemplo: sigue las bromas, pero no hables de precios",
}

var tuneZh = Tune{
	Speak:   speakZh,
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
	Speak:   speakEn,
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
	Speak:   speakJa,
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
	Speak:   speakEs,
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
