package words

// Follow is what is said of the questions that go out at a time.
type Follow struct {
	Title, Hint, Today, Tomorrow, Ended string
	Halted, Move, Other, Write          string
	Skip, Cancel, See                   string
	// States has a word for each state but set and done.
	States             map[string]string
	Then, Before, From func(string) string
	Moved, Skipped     string
	Cancelled          func(name string) string
}

var followZh = Follow{
	Title: "到点帮你问", Hint: "跟会话说「明早九点问下某某好了没」，到点先看聊天，还没说就替你问，结果写在这里", Today: "今天", Tomorrow: "明天", Ended: "有结果的",
	Halted: "已暂停，恢复后再问", Move: "改时间", Other: "别的时间…", Write: "比如：明天上午十点",
	Skip: "跳过这次", Cancel: "不问了", See: "去看看",
	States: map[string]string{"drafting": "正在看聊天", "ask": "等你点头", "ready": "准备发", "sending": "正在发", "waiting": "已问，等回复"},
	Then:   func(t string) string { return "下次 " + t }, Before: func(t string) string { return "对方休假，原定 " + t }, From: func(n string) string { return "「" + n + "」记的" },
	Moved: "时间改好了", Skipped: "这次不问，下次照常", Cancelled: func(n string) string { return "不再问「" + n + "」" },
}

var followEn = Follow{
	Title: "To ask later", Hint: "Tell a session “ask Owen tomorrow at nine if it is done”. It looks at the chat first, asks if they have not said, and the outcome stands here", Today: "Today", Tomorrow: "Tomorrow", Ended: "Settled",
	Halted: "Paused; it asks once you go on", Move: "Change time", Other: "Another time…", Write: "Such as: tomorrow at 10am",
	Skip: "Skip once", Cancel: "Do not ask", See: "Have a look",
	States: map[string]string{"drafting": "reading the chat", "ask": "waits for your yes", "ready": "about to go out", "sending": "sending", "waiting": "asked, no answer yet"},
	Then:   func(t string) string { return "next " + t }, Before: func(t string) string { return "they are on leave, it was " + t }, From: func(n string) string { return "noted by " + n },
	Moved: "The time is changed", Skipped: "Not this time, the next one as usual", Cancelled: func(n string) string { return n + " will not be asked" },
}

var followJa = Follow{
	Title: "時間になったら聞くこと", Hint: "セッションに「明日9時に○○さんに終わったか聞いて」と伝えると、時間に会話を確認し、まだなら代わりに聞きます。結果はここに出ます", Today: "今日", Tomorrow: "明日", Ended: "結果が出たもの",
	Halted: "一時停止中。再開後に聞きます", Move: "時刻を変更", Other: "ほかの時刻…", Write: "例：明日の午前10時",
	Skip: "今回は聞かない", Cancel: "聞かない", See: "確認する",
	States: map[string]string{"drafting": "会話を確認中", "ask": "承認待ち", "ready": "送信準備中", "sending": "送信中", "waiting": "送信済み、返事待ち"},
	Then:   func(t string) string { return "次回 " + t }, Before: func(t string) string { return "相手が休暇中、元は " + t }, From: func(n string) string { return "「" + n + "」が登録" },
	Moved: "時刻を変更しました", Skipped: "今回は聞きません。次回は通常どおりです", Cancelled: func(n string) string { return "「" + n + "」には聞きません" },
}

var followEs = Follow{
	Title: "Preguntas pendientes", Hint: "Dile a una sesión «mañana a las 9 pregunta a Owen si está listo». Mira antes el chat, pregunta si aún no lo ha dicho y deja aquí el resultado", Today: "Hoy", Tomorrow: "Mañana", Ended: "Resuelto",
	Halted: "En pausa; preguntará cuando reanudes", Move: "Cambiar hora", Other: "Otra hora…", Write: "Por ejemplo: mañana a las 10",
	Skip: "Saltar esta vez", Cancel: "No preguntar", See: "Ver",
	States: map[string]string{"drafting": "leyendo el chat", "ask": "espera tu sí", "ready": "a punto de salir", "sending": "enviando", "waiting": "preguntado, sin respuesta aún"},
	Then:   func(t string) string { return "próxima " + t }, Before: func(t string) string { return "está de vacaciones, era " + t }, From: func(n string) string { return "anotado por " + n },
	Moved: "Hora cambiada", Skipped: "Esta vez no; la próxima, como siempre", Cancelled: func(n string) string { return "No se preguntará a " + n },
}
