package words

// Waits is the list of who waits for the user's answer.
type Waits struct {
	Tab, See, None, NoneSub, Skip string
	Many, Idle                    func(n int) string
	Why                           map[string]string
	Old                           func(ago string) string
}

var waitsZh = Waits{
	Tab: "等你回", See: "看列表", None: "没有人在等你回", NoneSub: "别人最后说了话、你还没回的聊天，会列在这里", Skip: "不用回",
	Many: oneOrMany("1 个聊天等你回", "%d 个聊天等你回"), Idle: oneOrMany("1 个不用回", "%d 个不用回"),
	Why: map[string]string{"thanks": "对方只是道谢或答应", "seen": "你看过，一天没回", "dropped": "你点了不用回"},
	Old: named("连不上 Mac，这是%s的列表"),
}

var waitsEn = Waits{
	Tab: "Waiting", See: "Show", None: "Nobody is waiting for you", NoneSub: "Chats where the other side spoke last show up here", Skip: "No reply",
	Many: oneOrMany("1 chat waits for your reply", "%d chats wait for your reply"), Idle: oneOrMany("1 needs no reply", "%d need no reply"),
	Why: map[string]string{"thanks": "only thanks or a yes", "seen": "you read it a day ago", "dropped": "you said no reply"},
	Old: named("The Mac cannot be reached. This list is from %s"),
}

var waitsJa = Waits{
	Tab: "返信待ち", See: "見る", None: "返信待ちはありません", NoneSub: "相手の発言で止まっているチャットがここに並びます", Skip: "返信不要",
	Many: oneOrMany("1 件のチャットが返信待ち", "%d 件のチャットが返信待ち"), Idle: oneOrMany("返信不要 1 件", "返信不要 %d 件"),
	Why: map[string]string{"thanks": "お礼か了解だけ", "seen": "読んでから 1 日たちました", "dropped": "返信不要にしました"},
	Old: named("Mac につながりません。%sの一覧です"),
}

var waitsEs = Waits{
	Tab: "Esperan", See: "Ver", None: "Nadie espera tu respuesta", NoneSub: "Aquí salen los chats en los que la otra persona habló la última", Skip: "Sin respuesta",
	Many: oneOrMany("1 chat espera tu respuesta", "%d chats esperan tu respuesta"), Idle: oneOrMany("1 no necesita respuesta", "%d no necesitan respuesta"),
	Why: map[string]string{"thanks": "solo gracias o un sí", "seen": "lo leíste hace un día", "dropped": "dijiste que no"},
	Old: named("No se llega al Mac. Esta lista es de %s"),
}
