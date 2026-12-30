package words

// Memory is what the page of it says: matters, and what belongs to them.
type Memory struct {
	Title, Ask, Open, Settled, Where string
	None, NoneSub, NoneWith          string
	With                             func(name string) string
	All                              string
	Waits                            func(name string) string
	Done, Going                      string
	Came, Steps, People, Places      string
	Sessions, Notes                  string
	Why                              map[string]string
	Kind                             map[string]string
	Cut, Rename, NewName, Save       string
	Forget, Back                     string
	Answer, Answering, NoAnswer      string
	From, Found, Weak, NotFound      string
	NoSecrets                        string
}

var memoryZh = Memory{
	Title: "记忆", Ask: "问一句，比如「退款那个超时最后怎么定的」", Open: "还没完的", Settled: "最近定下来的", Where: "每天从日报整理一次，只存在这台电脑上。",
	None: "还没有记下的事", NoneSub: "式神日报每天整理一次，有了日报，这里就会有。", NoneWith: "还没有和 TA 有关的事",
	With: func(n string) string { return "和 " + n + " 有关的事" }, All: "看全部",
	Waits: func(n string) string { return "等 " + n }, Done: "办完了", Going: "还没完",
	Came: "定了什么", Steps: "来龙去脉", People: "涉及的人", Places: "在哪聊的", Sessions: "会话", Notes: "相关笔记",
	Why:  map[string]string{"with": "跟 TA 聊的", "asked": "在这里聊过", "named": "聊天里有 TA", "worked": "是它做的", "cited": "会话里写到了这条笔记"},
	Kind: map[string]string{"matter": "事", "person": "人", "session": "会话", "note": "笔记"},
	Cut:  "断开", Rename: "改名", NewName: "新名字", Save: "保存", Forget: "忘掉", Back: "返回",
	Answer: "用一句话回答", Answering: "正在写…", NoAnswer: "找到的内容答不了这个问题。", From: "出自", Found: "找到的", Weak: "可能有关", NotFound: "没找到", NoSecrets: "密码和密钥不会记在这里。",
}

var memoryEn = Memory{
	Title: "Memory", Ask: "Ask, such as “what did we decide about the refund timeout”", Open: "Still open", Settled: "Settled lately", Where: "Put together once a day from the daily report. It stays on this computer.",
	None: "Nothing kept yet", NoneSub: "It comes from the daily report, once a day.", NoneWith: "Nothing with them yet",
	With: func(n string) string { return "With " + n }, All: "See all",
	Waits: func(n string) string { return "Waiting for " + n }, Done: "Done", Going: "Still open",
	Came: "What was decided", Steps: "How it went", People: "People", Places: "Where it was talked about", Sessions: "Sessions", Notes: "Notes",
	Why:  map[string]string{"with": "You talked with them", "asked": "It was talked about here", "named": "They were in the chat", "worked": "It did the work", "cited": "A session wrote about this note"},
	Kind: map[string]string{"matter": "Matter", "person": "Person", "session": "Session", "note": "Note"},
	Cut:  "Unlink", Rename: "Rename", NewName: "New name", Save: "Save", Forget: "Forget", Back: "Back",
	Answer: "Answer in one sentence", Answering: "Writing…", NoAnswer: "What was found does not answer this.", From: "From", Found: "Found", Weak: "May be related", NotFound: "Nothing found", NoSecrets: "Passwords and keys are never kept here.",
}

var memoryJa = Memory{
	Title: "記憶", Ask: "例：「返金のタイムアウトは結局どうなった？」", Open: "続いている件", Settled: "最近決まったこと", Where: "日報から 1 日 1 回まとめます。このパソコンにだけ保存します。",
	None: "まだ記録がありません", NoneSub: "日報ができると、ここに表示されます。", NoneWith: "この人に関する件はまだありません",
	With: func(n string) string { return n + "さんに関する件" }, All: "すべて見る",
	Waits: func(n string) string { return n + "待ち" }, Done: "完了", Going: "継続中",
	Came: "決まったこと", Steps: "これまでの流れ", People: "関係する人", Places: "話した場所", Sessions: "セッション", Notes: "関連するメモ",
	Why:  map[string]string{"with": "この人と話しました", "asked": "ここで話しました", "named": "チャットにいました", "worked": "作業をしました", "cited": "セッションがこのメモに触れました"},
	Kind: map[string]string{"matter": "件名", "person": "ひと", "session": "セッション", "note": "メモ"},
	Cut:  "つながりを外す", Rename: "名前を変える", NewName: "新しい名前", Save: "保存する", Forget: "忘れる", Back: "戻る",
	Answer: "一文で答える", Answering: "書いています…", NoAnswer: "見つかった内容では答えられません。", From: "出典", Found: "見つかったもの", Weak: "関係がありそうなもの", NotFound: "見つかりませんでした", NoSecrets: "パスワードや鍵は、ここには記録しません。",
}

var memoryEs = Memory{
	Title: "Memoria", Ask: "Pregunta, por ejemplo «¿qué decidimos sobre los reembolsos?»", Open: "Sin terminar", Settled: "Decidido hace poco", Where: "Se prepara una vez al día a partir del informe diario. No sale de este ordenador.",
	None: "Aún no hay nada guardado", NoneSub: "Sale del informe diario, una vez al día.", NoneWith: "Aún no hay nada con esta persona",
	With: func(n string) string { return "Con " + n }, All: "Ver todo",
	Waits: func(n string) string { return "Espera a " + n }, Done: "Terminado", Going: "Sin terminar",
	Came: "Qué se decidió", Steps: "Cómo fue", People: "Personas", Places: "Dónde se habló", Sessions: "Sesiones", Notes: "Notas",
	Why:  map[string]string{"with": "Se habló con esta persona", "asked": "Se habló aquí", "named": "Estaba en el chat", "worked": "Hizo el trabajo", "cited": "Una sesión escribió sobre esta nota"},
	Kind: map[string]string{"matter": "Asunto", "person": "Persona", "session": "Sesión", "note": "Nota"},
	Cut:  "Separar", Rename: "Cambiar nombre", NewName: "Nombre nuevo", Save: "Guardar", Forget: "Olvidar", Back: "Volver",
	Answer: "Responder en una frase", Answering: "Escribiendo…", NoAnswer: "Lo encontrado no responde a esto.", From: "De", Found: "Encontrado", Weak: "Puede tener que ver", NotFound: "No se ha encontrado nada", NoSecrets: "Aquí nunca se guardan contraseñas ni claves.",
}
