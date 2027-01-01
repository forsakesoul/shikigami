package words

import "fmt"

// Waits is the list of who waits for the user's answer.
type Waits struct {
	AutoMoments, ManualFirst, StopMoments, OnlySimple string
	Tab, See, None, NoneSub, Skip                     string
	Many, Idle                                        func(n int) string
	Why                                               map[string]string
	Old                                               func(ago string) string
	// Given says when which session got the message, Now goes on with what that
	// one does.
	Given func(when, session string) string
	Now   map[string]string
	// The answer that the AI drafts.
	Write, Writing, Own, Send, Again, Undo, Soon, Going string
	NoDraft                                             func(why string) string
	Trouble                                             map[string]string
	// A comment in WeChat Moments.
	Moments, ToMine, Copy, Answered, PutAway, MaybeOut string
	Post                                               func(text string) string
}

func givenTo(plain, format string) func(string, string) string {
	return func(when, session string) string {
		if session == "" {
			return when + plain
		}
		return when + fmt.Sprintf(format, session)
	}
}

func noDraft(plain, format string) func(string) string {
	return func(why string) string {
		if why == "" {
			return plain
		}
		return fmt.Sprintf(format, why)
	}
}

var waitsZh = Waits{
	AutoMoments: "开启朋友圈留言自动回", ManualFirst: "先在这里手动回复一条朋友圈留言，发送成功后才能开启", StopMoments: "关闭朋友圈留言自动回", OnlySimple: "只回自己动态下的新夸奖和祝贺。其他留言留给你。下方显示最近七天的回复。",
	Moments: "微信朋友圈", ToMine: "回复了你的评论", Copy: "复制", Answered: "回过了", PutAway: "你收起了", MaybeOut: "不确定有没有发出去，去微信看一眼", Post: named("你发的：%s"),
	Tab: "等你回", See: "看列表", None: "没有人在等你回", NoneSub: "别人最后说了话、你还没回的聊天，会列在这里", Skip: "不用回",
	Many: oneOrMany("1 个聊天等你回", "%d 个聊天等你回"), Idle: oneOrMany("1 个不用回", "%d 个不用回"),
	Why:   map[string]string{"thanks": "对方只是道谢或答应", "wished": "你先祝过了", "seen": "你看过，一天没回", "dropped": "你点了不用回"},
	Old:   named("连不上 Mac，这是%s的列表"),
	Given: givenTo(" 交给了一个会话", " 交给了「%s」"),
	Now:   map[string]string{"working": "，正在干活", "idle": "，现在没在干活", "closed": "，会话已经关了", "unsure": "，不确定有没有收到"},
	Write: "帮我写", Writing: "正在写…", Own: "写回复", Send: "发送", Again: "重新写", Undo: "撤销", Soon: "10 秒后发出，App 关掉就不发", Going: "正在发出…",
	NoDraft: noDraft("这条要你自己写", "这条要你自己写：%s"),
	Trouble: map[string]string{
		"ai": "AI 没写出来，可以重新写或自己写", "answered": "你已经回过了", "changed": "对方又说了话，没有发。看过再发，或重新写", "paused": "现在是全部暂停，没有发",
		"session": "有会话在回这个聊天，没有发", "pace": "短时间发得太多，没有发。请晚一点再发", "failed": "没有发出去，可以再发一次", "unsure": "不确定有没有发出去，先去聊天里看一眼", "stopped": "式神没在运行，没有做成", "gone": "这条留言或朋友圈找不到了，没有发", "unsupported": "这台 Mac 的 wechat-use 还不能回留言，没有发。可以复制了去微信里贴", "late": "到点没发完，改回了草稿", "slept": "电脑睡着了，没有发，改回了草稿",
	},
}

var waitsEn = Waits{
	AutoMoments: "Turn on automatic replies in Moments", ManualFirst: "Send a reply here manually first. Once it succeeds, you can turn this on.", StopMoments: "Turn off automatic replies in Moments", OnlySimple: "Only new compliments and congratulations on your own posts get a reply. The rest wait for you. Replies from the last seven days appear below.",
	Moments: "WeChat Moments", ToMine: "Answers your comment", Copy: "Copy", Answered: "Answered", PutAway: "you put it away", MaybeOut: "It may have been sent. Look in WeChat", Post: named("Your post: %s"),
	Tab: "Waiting", See: "Show", None: "Nobody is waiting for you", NoneSub: "Chats where the other side spoke last show up here", Skip: "No reply",
	Many: oneOrMany("1 chat waits for your reply", "%d chats wait for your reply"), Idle: oneOrMany("1 needs no reply", "%d need no reply"),
	Why:   map[string]string{"thanks": "only thanks or a yes", "wished": "you wished them first", "seen": "you read it a day ago", "dropped": "you said no reply"},
	Old:   named("The Mac cannot be reached. This list is from %s"),
	Given: givenTo(": given to a session", ": given to “%s”"),
	Now:   map[string]string{"working": ", working now", "idle": ", not working now", "closed": ", closed by now", "unsure": ", may not have arrived"},
	Write: "Draft a reply", Writing: "Writing…", Own: "Write a reply", Send: "Send", Again: "Write another", Undo: "Undo", Soon: "Goes out in 10 seconds, not if the app is closed", Going: "Sending…",
	NoDraft: noDraft("This one needs your own words", "This one needs your own words: %s"),
	Trouble: map[string]string{
		"ai": "The AI wrote nothing. Try again or write it yourself", "answered": "You have answered already", "changed": "They wrote again, so it was not sent. Read it, then send or write another", "paused": "Everything is paused, so it was not sent",
		"session": "A session is answering this chat, so it was not sent", "pace": "Too many messages in a short time, so it was not sent. Try later", "failed": "It was not sent. You can send it again", "unsure": "It may have been sent. Look in the chat first", "stopped": "Shikigami was not running, so nothing was done", "gone": "The comment or the post is gone, so it was not sent", "unsupported": "wechat-use on this Mac cannot answer comments yet, so it was not sent. Copy it and paste it in WeChat", "late": "It did not go out in time and is a draft again", "slept": "The Mac was asleep, so it did not go out and is a draft again",
	},
}

var waitsJa = Waits{
	AutoMoments: "コメントに自動返信する", ManualFirst: "まずここで手動で返信してください。送信に成功すると有効にできます。", StopMoments: "自動返信を停止", OnlySimple: "自分の投稿への新しい褒め言葉やお祝いにだけ返信します。その他は自分で確認してください。過去7日間の返信を表示します。",
	Moments: "WeChat モーメンツ", ToMine: "自分のコメントへの返信", Copy: "コピー", Answered: "返信済み", PutAway: "片付けました", MaybeOut: "送れたかどうか不明です。WeChat で確認してください", Post: named("自分の投稿：%s"),
	Tab: "返信待ち", See: "見る", None: "返信待ちはありません", NoneSub: "相手の発言で止まっているチャットがここに並びます", Skip: "返信不要",
	Many: oneOrMany("1 件のチャットが返信待ち", "%d 件のチャットが返信待ち"), Idle: oneOrMany("返信不要 1 件", "返信不要 %d 件"),
	Why:   map[string]string{"thanks": "お礼か了解だけ", "wished": "先に挨拶済み", "seen": "読んでから 1 日たちました", "dropped": "返信不要にしました"},
	Old:   named("Mac につながりません。%sの一覧です"),
	Given: givenTo(" セッションに渡しました", " 「%s」に渡しました"),
	Now:   map[string]string{"working": "。作業中です", "idle": "。今は作業していません", "closed": "。もう閉じています", "unsure": "。届いたかは不明です"},
	Write: "下書きを頼む", Writing: "書いています…", Own: "返信を書く", Send: "送信", Again: "書き直す", Undo: "取り消す", Soon: "10 秒後に送信します。アプリを閉じると送りません", Going: "送信中…",
	NoDraft: noDraft("これはご自身で書いてください", "これはご自身で書いてください：%s"),
	Trouble: map[string]string{
		"ai": "AI は書けませんでした。書き直すか、ご自身で書いてください", "answered": "もう返信済みです", "changed": "相手がまた書いたため、送っていません。読んでから送るか、書き直してください", "paused": "すべて一時停止中のため、送っていません",
		"session": "セッションがこのチャットに返信中のため、送っていません", "pace": "短時間に送りすぎたため、送っていません。後でもう一度どうぞ", "failed": "送れませんでした。もう一度送れます", "unsure": "送れたかどうか不明です。先にチャットを確認してください", "stopped": "式神が動いていないため、何もしていません", "gone": "コメントか投稿が見つからないため、送っていません", "unsupported": "この Mac の wechat-use はまだコメントに返信できないため、送っていません。コピーして WeChat に貼り付けてください", "late": "時間までに送れず、下書きに戻しました", "slept": "Mac がスリープしていたため送らず、下書きに戻しました",
	},
}

var waitsEs = Waits{
	AutoMoments: "Activar respuestas automáticas en Momentos", ManualFirst: "Primero envía una respuesta manual aquí. Si se entrega, podrás activar la opción.", StopMoments: "Desactivar respuestas automáticas", OnlySimple: "Solo se responde a elogios y felicitaciones nuevos en tus publicaciones. Los demás comentarios quedan para ti. Aquí verás las respuestas de los últimos siete días.",
	Moments: "Momentos de WeChat", ToMine: "Responde a tu comentario", Copy: "Copiar", Answered: "Ya respondí", PutAway: "lo guardaste", MaybeOut: "Quizá se envió. Míralo en WeChat", Post: named("Tu publicación: %s"),
	Tab: "Esperan", See: "Ver", None: "Nadie espera tu respuesta", NoneSub: "Aquí salen los chats en los que la otra persona habló la última", Skip: "Sin respuesta",
	Many: oneOrMany("1 chat espera tu respuesta", "%d chats esperan tu respuesta"), Idle: oneOrMany("1 no necesita respuesta", "%d no necesitan respuesta"),
	Why:   map[string]string{"thanks": "solo gracias o un sí", "wished": "tú felicitaste antes", "seen": "lo leíste hace un día", "dropped": "dijiste que no"},
	Old:   named("No se llega al Mac. Esta lista es de %s"),
	Given: givenTo(": pasado a una sesión", ": pasado a «%s»"),
	Now:   map[string]string{"working": ", trabaja ahora", "idle": ", ahora no trabaja", "closed": ", ya está cerrada", "unsure": ", quizá no llegó"},
	Write: "Redactar", Writing: "Escribiendo…", Own: "Escribe una respuesta", Send: "Enviar", Again: "Escribir otra", Undo: "Deshacer", Soon: "Sale en 10 segundos; no, si cierras la app", Going: "Enviando…",
	NoDraft: noDraft("Esta la tienes que escribir tú", "Esta la tienes que escribir tú: %s"),
	Trouble: map[string]string{
		"ai": "La IA no escribió nada. Prueba otra vez o escribe tú", "answered": "Ya has respondido", "changed": "Volvió a escribir, así que no se envió. Léelo y envía, o pide otra", "paused": "Todo está en pausa, así que no se envió",
		"session": "Una sesión responde en este chat, así que no se envió", "pace": "Demasiados mensajes en poco tiempo, así que no se envió. Prueba más tarde", "failed": "No se envió. Puedes enviarlo otra vez", "unsure": "Quizá se envió. Mira antes en el chat", "stopped": "Shikigami no estaba en marcha, así que no se hizo nada", "gone": "El comentario o la publicación ya no está, así que no se envió", "unsupported": "El wechat-use de este Mac aún no responde comentarios, así que no se envió. Cópialo y pégalo en WeChat", "late": "No salió a tiempo y vuelve a ser un borrador", "slept": "El Mac estaba en reposo: no salió y vuelve a ser un borrador",
	},
}
