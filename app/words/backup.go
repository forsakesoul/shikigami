package words

import "fmt"

// Backup is what the settings say of the copies on this Mac.
type Backup struct {
	Title, Daily, None, Back string
	Newest                   func(ago string) string
	// Goes says what goes back with a copy, Stays what does not.
	Goes, Stays string
	// Whys is by desk.Copy.Why.
	Whys                map[string]string
	Gaps, Newer, Failed string
	// About the file to take along. Bring offers one on a new Mac, Kind names
	// such files, Moved and Partly are said after going back.
	File, FileSub, Save, Open, Bring, Kind        string
	SaveTitle, SaveSub, OpenTitle, OpenSub, Next  string
	Password, Again, Short, Differ, Wrong, NoFile string
	Moved, Partly                                 string
	// Went says that they went back to a copy, Other which apps did not.
	Went, Other func(string) string
	// People says how many colleagues were found again on this computer.
	People func(met, all int, busy bool) string
}

var backupZh = Backup{
	File:      "存成一个文件",
	FileSub:   "换电脑或防硬盘坏。必须设密码，式神不会上传",
	Save:      "存一份",
	Open:      "从文件恢复",
	Bring:     "有备份文件？从文件恢复",
	Kind:      "式神备份",
	SaveTitle: "存一份备份",
	SaveSub:   "设一个密码，打开这个文件时要用。式神不保存密码，忘了谁也打不开。文件里有人名、日报和记忆，不含聊天软件的登录。",
	OpenTitle: "从文件恢复",
	OpenSub:   "输入存这个文件时设的密码。",
	Next:      "下一步",
	Password:  "密码",
	Again:     "再输一遍",
	Short:     "密码至少 8 个字符",
	Differ:    "两次输的不一样",
	Wrong:     "密码不对，或者文件坏了",
	NoFile:    "这不是式神的备份文件，或者文件坏了",
	Moved:     "数据来自另一台电脑，聊天软件要在这台上重新登录。",
	Partly:    "有一部分没换成，再试一次。",
	Title:     "备份", Daily: "每天自动留一份", None: "还没有。值班开着时会自动存第一份", Back: "恢复",
	Newest: func(ago string) string { return "只在这台 Mac 上，最近一份是" + ago },
	Goes:   "接管了谁、信任的人、设置、人脉、分工、梳理出来的和跟进会回到那天。",
	Stays:  "日报、记忆、日程和待办不动，丢了或坏了才从备份补上。聊天记录和各软件的登录不在备份里。",
	Whys:   map[string]string{"day": "每天一份", "update": "更新前", "back": "恢复前，点它能退回去"}, Gaps: "有一部分没读到", Newer: "来自更新的版本，先更新式神",
	Failed: "最近一次没存成，可能是磁盘满了。过会儿会再试。",
	Went: func(to string) string {
		return "已恢复到 " + to + "，现在全部暂停。看过没问题，再继续值班。"
	},
	Other: func(apps string) string {
		return apps + " 没有动，现在登录的是另一个账号。它也暂停了。"
	},
	People: func(met, all int, busy bool) string {
		if busy {
			return fmt.Sprintf("正在飞书里找回同事，共 %d 位，已找到 %d 位。", all, met)
		}
		return fmt.Sprintf("飞书里的同事找回 %d 位，共 %d 位。没找到的要重新读。", met, all)
	},
}

var backupEn = Backup{
	File:      "Save as one file",
	FileSub:   "For a new computer, or if the disk fails. It needs a password, and Shikigami uploads nothing",
	Save:      "Save a copy",
	Open:      "Open a file",
	Bring:     "Have a backup file? Go back to it",
	Kind:      "Shikigami backup",
	SaveTitle: "Save a copy",
	SaveSub:   "Choose a password for opening this file. Shikigami does not keep it, and without it nobody can open the file. In it are names, daily reports and the memory, but no sign-ins.",
	OpenTitle: "Go back to a file",
	OpenSub:   "Enter the password that was chosen when the file was saved.",
	Next:      "Next",
	Password:  "Password",
	Again:     "The same again",
	Short:     "At least 8 characters",
	Differ:    "The two are not the same",
	Wrong:     "The password is wrong, or the file is damaged",
	NoFile:    "This is no backup of Shikigami, or it is damaged",
	Moved:     "It came from another computer, so sign in to the chat apps on this one.",
	Partly:    "Part of it could not be put in place. Try once more.",
	Title:     "Backup", Daily: "A copy every day", None: "None yet. The first is made while on-call runs", Back: "Go back",
	Newest: func(ago string) string { return "Only on this Mac, the newest " + ago },
	Goes:   "Goes back to that day: covered chats, trusted people, settings, people, who does what, what was read from chats, follow-ups.",
	Stays:  "Stays as it is: the daily report, memory, dates and to-dos. They come from the copy only if they are gone or broken. Chat history and sign-ins are not in it.",
	Whys:   map[string]string{"day": "Daily", "update": "Before an update", "back": "Before going back; choose it to undo that"}, Gaps: "part of it could not be read", Newer: "from a newer version, update Shikigami first",
	Failed: "The last copy could not be made. The disk may be full. It is tried again later.",
	Went: func(to string) string {
		return "Went back to " + to + ". Everything is paused. Have a look, then go on."
	},
	Other: func(apps string) string {
		return apps + " was left as it is: another account is signed in there now. It is paused too."
	},
	People: func(met, all int, busy bool) string {
		if busy {
			return fmt.Sprintf("Looking for your colleagues in Lark: %d of %d found so far.", met, all)
		}
		return fmt.Sprintf("%d of %d colleagues were found again in Lark. The others are read anew.", met, all)
	},
}

var backupJa = Backup{
	File:      "1 つのファイルに保存",
	FileSub:   "パソコンの買い替えやディスクの故障に備えます。パスワードが必要で、式神がアップロードすることはありません",
	Save:      "保存",
	Open:      "ファイルから復元",
	Bring:     "バックアップファイルから復元",
	Kind:      "式神のバックアップ",
	SaveTitle: "バックアップを保存",
	SaveSub:   "このファイルを開くためのパスワードを決めてください。式神は保存しないため、忘れると誰も開けません。人の名前、日報、記憶が入りますが、チャットアプリのログインは含みません。",
	OpenTitle: "ファイルから復元",
	OpenSub:   "保存したときに決めたパスワードを入力してください。",
	Next:      "次へ",
	Password:  "パスワード",
	Again:     "もう一度入力",
	Short:     "8 文字以上にしてください",
	Differ:    "2 回の入力が一致しません",
	Wrong:     "パスワードが違うか、ファイルが壊れています",
	NoFile:    "式神のバックアップではないか、ファイルが壊れています",
	Moved:     "別のコンピューターのデータです。チャットアプリにはこの Mac でログインし直してください。",
	Partly:    "一部を置き換えられませんでした。もう一度お試しください。",
	Title:     "バックアップ", Daily: "毎日自動で保存", None: "まだありません。当番が動いている間に最初の 1 つを作ります", Back: "復元",
	Newest: func(ago string) string { return "この Mac にだけ保存します。最新は" + ago },
	Goes:   "その日に戻るもの：対応するチャット、信頼する人、設定、人の情報、担当、読み取った内容、フォローアップ。",
	Stays:  "そのままのもの：日報、記憶、予定、ToDo。なくなったか壊れたときだけバックアップから戻します。チャットの履歴と各アプリのログインは含みません。",
	Whys:   map[string]string{"day": "毎日", "update": "更新の前", "back": "復元の前。選ぶと元に戻せます"}, Gaps: "一部を読み取れませんでした", Newer: "新しい版のものです。先に式神を更新してください",
	Failed: "前回は保存できませんでした。ディスクの空きがないのかもしれません。後でもう一度試します。",
	Went: func(to string) string {
		return to + " に戻しました。すべて一時停止中です。確認してから再開してください。"
	},
	Other: func(apps string) string {
		return apps + " は別のアカウントでログイン中のため、そのままです。こちらも一時停止しました。"
	},
	People: func(met, all int, busy bool) string {
		if busy {
			return fmt.Sprintf("Lark で同僚を探しています。%d 人中 %d 人が見つかりました。", all, met)
		}
		return fmt.Sprintf("Lark の同僚は %d 人中 %d 人が見つかりました。ほかの人は読み直します。", all, met)
	},
}

var backupEs = Backup{
	File:      "Guardar en un archivo",
	FileSub:   "Para cambiar de equipo o por si falla el disco. Lleva contraseña y Shikigami no lo sube a ningún sitio",
	Save:      "Guardar una copia",
	Open:      "Abrir un archivo",
	Bring:     "¿Tienes una copia? Restaurar desde el archivo",
	Kind:      "Copia de Shikigami",
	SaveTitle: "Guardar una copia",
	SaveSub:   "Elige una contraseña para abrir este archivo. Shikigami no la guarda y sin ella nadie puede abrirlo. Contiene nombres, informes diarios y la memoria, pero ninguna sesión iniciada.",
	OpenTitle: "Restaurar desde un archivo",
	OpenSub:   "Escribe la contraseña que elegiste al guardar el archivo.",
	Next:      "Siguiente",
	Password:  "Contraseña",
	Again:     "Otra vez",
	Short:     "Al menos 8 caracteres",
	Differ:    "No coinciden",
	Wrong:     "La contraseña no es correcta o el archivo está dañado",
	NoFile:    "No es una copia de Shikigami o está dañada",
	Moved:     "Los datos vienen de otro equipo: inicia sesión en los chats en este.",
	Partly:    "Una parte no se pudo sustituir. Inténtalo otra vez.",
	Title:     "Copia de seguridad", Daily: "Una copia cada día", None: "Aún no hay ninguna. La primera se hace con la guardia en marcha", Back: "Restaurar",
	Newest: func(ago string) string { return "Solo en este Mac, la última " + ago },
	Goes:   "Vuelve a ese día: chats cubiertos, personas de confianza, ajustes, personas, quién hace qué, lo leído en los chats y los seguimientos.",
	Stays:  "No cambia: el informe diario, la memoria, las fechas y las tareas. Solo salen de la copia si faltan o están dañados. No incluye el historial de los chats ni las sesiones iniciadas.",
	Whys:   map[string]string{"day": "Diaria", "update": "Antes de actualizar", "back": "Antes de restaurar; elígela para deshacerlo"}, Gaps: "una parte no se pudo leer", Newer: "es de una versión más nueva, actualiza antes Shikigami",
	Failed: "No se pudo hacer la última copia. Quizá el disco esté lleno. Se intentará más tarde.",
	Went: func(to string) string {
		return "Restaurado a " + to + ". Todo está en pausa. Revísalo y luego continúa."
	},
	Other: func(apps string) string {
		return apps + " queda como está: ahora hay otra cuenta. También está en pausa."
	},
	People: func(met, all int, busy bool) string {
		if busy {
			return fmt.Sprintf("Buscando a tus colegas en Lark: %d de %d por ahora.", met, all)
		}
		return fmt.Sprintf("Colegas encontrados de nuevo en Lark: %d de %d. Lo de los demás se lee otra vez.", met, all)
	},
}
