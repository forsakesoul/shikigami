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
	// Sparing is the level where little is said in a group. Share says how many
	// of today's messages there an AI wrote. Much stands where that is a lot, and
	// Change beside it leads to the levels.
	Sparing, Much, Change string
	SparingSub            func(most int) string
	Share                 func(ai, all int) string
	Title                 func(name string) string
	Speak                 Speak
	Full                  func(until time.Time) string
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
	Learn                                           SpeakLearn
}

// SpeakLearn is learning how the user writes from one chat. Asks says before the
// press what happens. Found has the days, the messages, the characters in one
// and how many come in a row.
type SpeakLearn struct {
	Item, Again, Asks, Reading, Writing, Stop string
	Title, Unsent                             string
	Found                                     func(days, n, usual, turn int) string
	Now, Then, Was, Examples, ExamplesSub     string
	Drop                                      func(example string) string
	Hidden                                    func(n int) string
	Use, No, Leave, Few, Failed, Retry, OK    string
	There                                     map[string][2]string // on the Mac or a phone: it goes on, and it is done
	Here                                      string
	FewSub                                    func(days, n int) string
	From                                      func(date string, n int) string
}

var speakZh = Speak{
	Learn: SpeakLearn{
		Hidden: func(n int) string { return "还有 " + strconv.Itoa(n) + " 组例子，在 Mac 上看和改" },
		There:  map[string][2]string{"mac": {"正在 Mac 上学。学好以后在 Mac 上看。", "学好了，请在 Mac 上看像不像。"}, "phone": {"正在手机上学。学好以后在那边看。", "学好了，请在手机上看像不像。"}}, Here: "在这里重新学",
		Item: "学我在这里怎么说话", Again: "重新学", Asks: "学的时候只读这个聊天最近 30 天的消息，你打的字太少就读到 90 天。读到的内容会交给你选的 AI 总结，什么都不会发出去。",
		Reading: "在读你在这里打过的消息…", Writing: "在试着按你的写法回几句，要一两分钟…", Stop: "不学了",
		Title: "像你吗？", Unsent: "都没有发出去",
		Found: func(days, n, usual, turn int) string {
			in := "一次发 1 条"
			if turn > 1 {
				in = "一次发 1 到 " + strconv.Itoa(turn) + " 条"
			}
			return "读了 " + strconv.Itoa(days) + " 天的消息，你自己打了 " + strconv.Itoa(n) + " 条，平时一条 " + strconv.Itoa(usual) + " 个字，" + in + "。看得出是 AI 代发、转发和长段粘贴的没算进去。"
		},
		Now: "现在的写法", Then: "学了以后", Was: "你当时回的", Examples: "会存下的例子", ExamplesSub: "只存在这台 Mac，不带到别的聊天。不合适的可以去掉。",
		Drop: func(e string) string { return "去掉：" + e }, Use: "像，就用这个", No: "再写一次", Leave: "不要了",
		Few: "你在这里打的字太少，学不出来", FewSub: func(days, n int) string {
			return strconv.Itoa(days) + " 天里只有 " + strconv.Itoa(n) + " 条是你自己打的，不够学。先按现在的写法来，也可以自己写一份。"
		},
		Failed: "这次没学成，什么都没改。", Retry: "再试一次", OK: "知道了",
		From: func(date string, n int) string {
			return date + "从你自己打的 " + strconv.Itoa(n) + " 条里学的"
		},
	},
	Item: "在这里怎么说话", Gets: "AI 在这里写消息时，拿到的就是下面这些。",
	Usual: "你平时的写法", NoUsual: "你还没写过平时怎么说话，AI 按一般的写法来。",
	Marked: "这里的消息带 AI 标记，所以 AI 不学你的口气。", None: "没有", Long: "太长了，AI 收不全。最多约 200 个字。",
	SubOwn: "按这里单独的写法", SubUsual: "按你平时的写法", SubMarked: "带 AI 标记，不学你的口气",
	Edit: "改", Write: "给这里单独写一份", Save: "保存", Cancel: "取消", Before: "退回上一版", Back: "改回按平时的", Return: "返回",
	This: [2]string{"跟这个人单独的写法", "这个群单独的写法"}, Wants: [2]string{"你对这个聊天的要求", "你对这个群的要求"},
	Hint: "平时多长、一次发几条、标点怎么用。放两三句你真发过的，比形容更管用。有了这份，你平时的写法就不再带到这里。", WantsHint: "比如：开玩笑可以接一句，别聊价格",
}

var speakEn = Speak{
	Learn: SpeakLearn{
		Hidden: func(n int) string {
			return "Examples kept on your Mac: " + strconv.Itoa(n) + ". See and change it there"
		},
		There: map[string][2]string{"mac": {"It is learning on your Mac. Look there when it is done.", "It is done. See on your Mac whether it sounds like you."}, "phone": {"It is learning on your phone. Look there when it is done.", "It is done. See on your phone whether it sounds like you."}}, Here: "Learn here instead",
		Item: "Learn how I write here", Again: "Learn again", Asks: "This reads only this chat, the last 30 days, or 90 if you typed little. The AI you chose sums up what was read. Nothing is sent to anybody in the chat.",
		Reading: "Reading what you typed here…", Writing: "Trying a few answers in your way, a minute or two…", Stop: "Stop",
		Title: "Sounds like you?", Unsent: "None of this was sent",
		Found: func(days, n, usual, turn int) string {
			in := "one at a time"
			if turn > 1 {
				in = "one to " + strconv.Itoa(turn) + " at a time"
			}
			return "In " + strconv.Itoa(days) + " days you typed " + strconv.Itoa(n) + " messages yourself, usually " + strconv.Itoa(usual) + " characters, " + in + ". What looks sent by an AI, forwarded or pasted was left out."
		},
		Now: "Now", Then: "After learning", Was: "What you answered", Examples: "Examples that are kept", ExamplesSub: "Only on this Mac, and for no other chat. Take out what does not fit.",
		Drop: func(e string) string { return "Take out: " + e }, Use: "That's me, use it", No: "Try again", Leave: "Leave it",
		Few: "You typed too little here to learn from", FewSub: func(days, n int) string {
			return "Messages you typed yourself in " + strconv.Itoa(days) + " days: " + strconv.Itoa(n) + ". That is not enough. It stays as it is now, or you write one yourself."
		},
		Failed: "That did not work. Nothing was changed.", Retry: "Try again", OK: "OK",
		From: func(date string, n int) string {
			return "Learnt on " + date + " from " + strconv.Itoa(n) + " messages you typed"
		},
	},
	Item: "How you write here", Gets: "This is what an AI gets when it writes here.",
	Usual: "How you usually write", NoUsual: "You have not noted how you usually write. The AI writes plainly.",
	Marked: "Messages here carry the AI mark, so the AI does not write in your voice.", None: "Nothing", Long: "Too long to reach the AI whole. At most about 600 letters.",
	SubOwn: "In a way of its own", SubUsual: "As you usually write", SubMarked: "With the AI mark, not in your voice",
	Edit: "Edit", Write: "Write one for this chat", Save: "Save", Cancel: "Cancel", Before: "Previous version", Back: "Use the usual one", Return: "Back",
	This: [2]string{"How you write to this person", "How you write in this group"}, Wants: [2]string{"What you want in this chat", "What you want in this group"},
	Hint: "How long, how many messages at a time, which punctuation. Two or three lines you really sent say more than a description. With this, how you usually write no longer goes here.", WantsHint: "Such as: joke back, but do not talk about prices",
}

var speakJa = Speak{
	Learn: SpeakLearn{
		Hidden: func(n int) string {
			return "ほかに例が " + strconv.Itoa(n) + " 件あります。確認と編集は Mac で"
		},
		There: map[string][2]string{"mac": {"Mac で学習中です。終わったら Mac で確認してください。", "学習が終わりました。あなたらしいか、Mac で確認してください。"}, "phone": {"スマートフォンで学習中です。終わったらそちらで確認してください。", "学習が終わりました。あなたらしいか、スマートフォンで確認してください。"}}, Here: "ここで学び直す",
		Item: "ここでの話し方を学ばせる", Again: "学び直す", Asks: "読むのはこのチャットだけで、直近 30 日分です。あなたの発言が少なければ 90 日分まで読みます。読んだ内容は、選んである AI がまとめます。相手には何も送りません。",
		Reading: "ここであなたが打ったメッセージを読んでいます…", Writing: "あなたの書き方で返信を試しています。1、2 分かかります…", Stop: "やめる",
		Title: "あなたらしいですか？", Unsent: "どれも送信していません",
		Found: func(days, n, usual, turn int) string {
			in := "一度に 1 通"
			if turn > 1 {
				in = "一度に 1〜" + strconv.Itoa(turn) + " 通"
			}
			return strconv.Itoa(days) + " 日間で、あなたが打ったのは " + strconv.Itoa(n) + " 通。普段は " + strconv.Itoa(usual) + " 文字ほどで、" + in + "です。AI の代筆らしいもの、転送、長い貼り付けは除きました。"
		},
		Now: "今の書き方", Then: "学んだあと", Was: "あなたの実際の返信", Examples: "保存する例", ExamplesSub: "この Mac だけに保存し、ほかのチャットでは使いません。合わないものは外せます。",
		Drop: func(e string) string { return "外す：" + e }, Use: "自分らしい、これを使う", No: "もう一度", Leave: "使わない",
		Few: "ここでの発言が少なく、学べません", FewSub: func(days, n int) string {
			return strconv.Itoa(days) + " 日間であなたが打ったのは " + strconv.Itoa(n) + " 通だけで、足りません。今の書き方のままにします。自分で書くこともできます。"
		},
		Failed: "うまくいきませんでした。何も変えていません。", Retry: "もう一度試す", OK: "わかりました",
		From: func(date string, n int) string {
			return date + "に、あなたが打った " + strconv.Itoa(n) + " 通から学びました"
		},
	},
	Item: "ここでの話し方", Gets: "AI がここで書くときに受け取るのは、次の内容です。",
	Usual: "普段の書き方", NoUsual: "普段の書き方のメモはまだありません。AI は一般的な書き方をします。",
	Marked: "ここのメッセージには AI の印が付くため、AI はあなたの口調をまねません。", None: "なし", Long: "長すぎて AI に全部は届きません。約 200 文字までです。",
	SubOwn: "ここだけの書き方", SubUsual: "普段の書き方", SubMarked: "AI の印付き。口調はまねません",
	Edit: "編集", Write: "ここだけの書き方を書く", Save: "保存する", Cancel: "キャンセル", Before: "前の版に戻す", Back: "普段の書き方に戻す", Return: "戻る",
	This: [2]string{"この人への書き方", "このグループでの書き方"}, Wants: [2]string{"このチャットへの要望", "このグループへの要望"},
	Hint: "長さ、一度に送る数、句読点など。実際に送った文を 2、3 個入れると、説明より伝わります。これがあると、普段の書き方はここでは使いません。", WantsHint: "例：冗談には一言返す。値段の話はしない",
}

var speakEs = Speak{
	Learn: SpeakLearn{
		Hidden: func(n int) string {
			return "Ejemplos guardados en tu Mac: " + strconv.Itoa(n) + ". Míralos y cámbialos allí"
		},
		There: map[string][2]string{"mac": {"Está aprendiendo en tu Mac. Míralo allí cuando termine.", "Ya está. Mira en tu Mac si suena a ti."}, "phone": {"Está aprendiendo en tu teléfono. Míralo allí cuando termine.", "Ya está. Mira en tu teléfono si suena a ti."}}, Here: "Aprender aquí",
		Item: "Aprender cómo escribo aquí", Again: "Aprender de nuevo", Asks: "Solo lee este chat, los últimos 30 días, o 90 si escribiste poco. La IA que elegiste resume lo leído. No se envía nada a nadie del chat.",
		Reading: "Leyendo lo que escribiste aquí…", Writing: "Probando respuestas a tu manera, uno o dos minutos…", Stop: "Parar",
		Title: "¿Suena a ti?", Unsent: "Nada de esto se envió",
		Found: func(days, n, usual, turn int) string {
			in := "de uno en uno"
			if turn > 1 {
				in = "de uno a " + strconv.Itoa(turn) + " seguidos"
			}
			return "En " + strconv.Itoa(days) + " días escribiste tú " + strconv.Itoa(n) + " mensajes, normalmente de " + strconv.Itoa(usual) + " caracteres, " + in + ". Se dejó fuera lo que parece enviado por una IA, reenviado o pegado."
		},
		Now: "Ahora", Then: "Después de aprender", Was: "Lo que respondiste", Examples: "Ejemplos que se guardan", ExamplesSub: "Solo en este Mac y para ningún otro chat. Quita los que no encajen.",
		Drop: func(e string) string { return "Quitar: " + e }, Use: "Soy yo, usar esto", No: "Otra vez", Leave: "Dejarlo",
		Few: "Escribiste muy poco aquí para aprender", FewSub: func(days, n int) string {
			return "Mensajes escritos por ti en " + strconv.Itoa(days) + " días: " + strconv.Itoa(n) + ". No bastan. Sigue como ahora, o escribe una tú."
		},
		Failed: "No salió bien. No se cambió nada.", Retry: "Reintentar", OK: "Entendido",
		From: func(date string, n int) string {
			return "Aprendido el " + date + " de " + strconv.Itoa(n) + " mensajes tuyos"
		},
	},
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
	Sparing: "少说话", SparingSub: func(n int) string {
		return "只回正经问题、报问题和等结果的。玩笑和夸奖不接，不急的隔几分钟再回，一小时最多 " + strconv.Itoa(n) + " 条"
	},
	Share: func(ai, all int) string {
		return "今天 AI 说了 " + strconv.Itoa(ai) + " 条，占 " + portion(ai, all)
	},
	Much: "AI 今天在这里说得偏多", Change: "怎么回",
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
	Sparing: "Say less", SparingSub: func(n int) string {
		return "Only serious questions, problems and people waiting for a result. No jokes or praise, and what can wait comes a few minutes later. At most " + strconv.Itoa(n) + " an hour"
	},
	Share: func(ai, all int) string {
		return "AI wrote " + strconv.Itoa(ai) + " today, " + portion(ai, all)
	},
	Much: "The AI says a lot here today", Change: "Change",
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
	Sparing: "控えめ", SparingSub: func(n int) string {
		return "まじめな質問、不具合の報告、結果待ちにだけ返信。冗談や称賛には返さず、急がないものは数分おいて送信。1 時間に最大 " + strconv.Itoa(n) + " 件"
	},
	Share: func(ai, all int) string {
		return "今日は AI が " + strconv.Itoa(ai) + " 件、" + portion(ai, all)
	},
	Much: "今日はここでの AI の発言が多めです", Change: "変更",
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
	Sparing: "Hablar menos", SparingSub: func(n int) string {
		return "Solo preguntas serias, problemas y quien espera un resultado. Sin bromas ni halagos, y lo que no corre prisa sale unos minutos después. Máximo " + strconv.Itoa(n) + " por hora"
	},
	Share: func(ai, all int) string {
		return "Hoy la IA escribió " + strconv.Itoa(ai) + ", el " + portion(ai, all)
	},
	Much: "Hoy la IA habla mucho aquí", Change: "Cambiar",
	Fine: "Ajustes finos", Always: "Siempre igual: dinero, accesos y promesas pasan antes por ti, y nunca niega ser una IA si se lo preguntan en serio.",
	Item: "Cómo responder…", Title: named("Respuestas en «%s»"), Most: "Máximo de mensajes por hora", None: "Sin límite",
	Counts: "Solo cuenta lo que de verdad se envió. Al llegar al límite se detiene y sigue cuando hay hueco.",
	Full: func(t time.Time) string {
		return "Solo cuenta lo que de verdad se envió. Se llegó al límite, sigue a las " + clock(t) + "."
	},
	Risk: "Con más de 10, es más fácil que WeChat lo tome por envío automático y restrinja o bloquee la cuenta.",
}

func portion(part, all int) string { return strconv.Itoa((part*100+all/2)/max(all, 1)) + "%" }
