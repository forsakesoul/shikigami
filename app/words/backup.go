package words

// Backup is what the settings say of the copies on this Mac.
type Backup struct {
	Title, Daily, None, Back string
	Newest                   func(ago string) string
	// Goes says what goes back with a copy, Stays what does not.
	Goes, Stays string
	// Whys is by desk.Copy.Why.
	Whys                map[string]string
	Gaps, Newer, Failed string
	// Went says that they went back to a copy, Other which apps did not.
	Went, Other func(string) string
}

var backupZh = Backup{
	Title: "备份", Daily: "每天自动留一份", None: "还没有。值班开着时会自动存第一份", Back: "恢复",
	Newest: func(ago string) string { return "只在这台 Mac 上，最近一份是" + ago },
	Goes:   "接管了谁、信任的人、设置、人脉、分工、学到的东西和跟进会回到那天。",
	Stays:  "日报、记忆、日程和待办不动，丢了或坏了才从备份补上。聊天记录和各软件的登录不在备份里。",
	Whys:   map[string]string{"day": "每天一份", "update": "更新前", "back": "恢复前，点它能退回去"}, Gaps: "有一部分没读到", Newer: "来自更新的版本，先更新式神",
	Failed: "最近一次没存成，可能是磁盘满了。过会儿会再试。",
	Went: func(to string) string {
		return "已恢复到 " + to + "，现在全部暂停。看过没问题，再继续值班。"
	},
	Other: func(apps string) string {
		return apps + " 没有动，现在登录的是另一个账号。它也暂停了。"
	},
}

var backupEn = Backup{
	Title: "Backup", Daily: "A copy every day", None: "None yet. The first is made while on-call runs", Back: "Go back",
	Newest: func(ago string) string { return "Only on this Mac, the newest " + ago },
	Goes:   "Goes back to that day: covered chats, trusted people, settings, people, who does what, what was learned, follow-ups.",
	Stays:  "Stays as it is: the daily report, memory, dates and to-dos. They come from the copy only if they are gone or broken. Chat history and sign-ins are not in it.",
	Whys:   map[string]string{"day": "Daily", "update": "Before an update", "back": "Before going back; choose it to undo that"}, Gaps: "part of it could not be read", Newer: "from a newer version, update Shikigami first",
	Failed: "The last copy could not be made. The disk may be full. It is tried again later.",
	Went: func(to string) string {
		return "Went back to " + to + ". Everything is paused. Have a look, then go on."
	},
	Other: func(apps string) string {
		return apps + " was left as it is: another account is signed in there now. It is paused too."
	},
}

var backupJa = Backup{
	Title: "バックアップ", Daily: "毎日自動で保存", None: "まだありません。当番が動いている間に最初の 1 つを作ります", Back: "復元",
	Newest: func(ago string) string { return "この Mac にだけ保存します。最新は" + ago },
	Goes:   "その日に戻るもの：対応するチャット、信頼する人、設定、人の情報、担当、学んだこと、フォローアップ。",
	Stays:  "そのままのもの：日報、記憶、予定、ToDo。なくなったか壊れたときだけバックアップから戻します。チャットの履歴と各アプリのログインは含みません。",
	Whys:   map[string]string{"day": "毎日", "update": "更新の前", "back": "復元の前。選ぶと元に戻せます"}, Gaps: "一部を読み取れませんでした", Newer: "新しい版のものです。先に式神を更新してください",
	Failed: "前回は保存できませんでした。ディスクの空きがないのかもしれません。後でもう一度試します。",
	Went: func(to string) string {
		return to + " に戻しました。すべて一時停止中です。確認してから再開してください。"
	},
	Other: func(apps string) string {
		return apps + " は別のアカウントでログイン中のため、そのままです。こちらも一時停止しました。"
	},
}

var backupEs = Backup{
	Title: "Copia de seguridad", Daily: "Una copia cada día", None: "Aún no hay ninguna. La primera se hace con la guardia en marcha", Back: "Restaurar",
	Newest: func(ago string) string { return "Solo en este Mac, la última " + ago },
	Goes:   "Vuelve a ese día: chats cubiertos, personas de confianza, ajustes, personas, quién hace qué, lo aprendido y los seguimientos.",
	Stays:  "No cambia: el informe diario, la memoria, las fechas y las tareas. Solo salen de la copia si faltan o están dañados. No incluye el historial de los chats ni las sesiones iniciadas.",
	Whys:   map[string]string{"day": "Diaria", "update": "Antes de actualizar", "back": "Antes de restaurar; elígela para deshacerlo"}, Gaps: "una parte no se pudo leer", Newer: "es de una versión más nueva, actualiza antes Shikigami",
	Failed: "No se pudo hacer la última copia. Quizá el disco esté lleno. Se intentará más tarde.",
	Went: func(to string) string {
		return "Restaurado a " + to + ". Todo está en pausa. Revísalo y luego continúa."
	},
	Other: func(apps string) string {
		return apps + " queda como está: ahora hay otra cuenta. También está en pausa."
	},
}
