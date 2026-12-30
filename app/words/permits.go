package words

// Permits is what macOS allows the app, in the settings. The keys of Names and
// About are those of the view, and of State the states that show.
type Permits struct {
	Title               string
	Names, About, State map[string]string
}

var permitsZh = Permits{
	Title: "权限",
	Names: map[string]string{"notices": "通知", "calendar": "日历", "reminders": "提醒事项", "terminals": "自动化"},
	About: map[string]string{"notices": "把要你定的事和提醒弹出来", "calendar": "把约好的事写进「式神」日历", "reminders": "把要交的东西写进「式神」列表", "terminals": "打开会话时，切到它所在的终端标签"},
	State: map[string]string{"granted": "已允许", "denied": "没允许", "unasked": "还没问"},
}

var permitsEn = Permits{
	Title: "Permissions",
	Names: map[string]string{"notices": "Notifications", "calendar": "Calendar", "reminders": "Reminders", "terminals": "Automation"},
	About: map[string]string{"notices": "Shows what you have to decide, and reminders", "calendar": "Writes what you agreed on into the calendar Shikigami", "reminders": "Writes what is due into the list Shikigami", "terminals": "Switches to the terminal tab of a session that you open"},
	State: map[string]string{"granted": "Allowed", "denied": "Not allowed", "unasked": "Not asked yet"},
}

var permitsJa = Permits{
	Title: "アクセス許可",
	Names: map[string]string{"notices": "通知", "calendar": "カレンダー", "reminders": "リマインダー", "terminals": "オートメーション"},
	About: map[string]string{"notices": "判断が必要なことやお知らせを表示します", "calendar": "約束した予定をカレンダー「式神」に書き込みます", "reminders": "期限のあるものをリスト「式神」に書き込みます", "terminals": "セッションを開くとき、そのターミナルのタブに切り替えます"},
	State: map[string]string{"granted": "許可済み", "denied": "許可されていません", "unasked": "未確認"},
}

var permitsEs = Permits{
	Title: "Permisos",
	Names: map[string]string{"notices": "Notificaciones", "calendar": "Calendario", "reminders": "Recordatorios", "terminals": "Automatización"},
	About: map[string]string{"notices": "Muestra lo que tienes que decidir y los avisos", "calendar": "Escribe lo acordado en el calendario Shikigami", "reminders": "Escribe lo que vence en la lista Shikigami", "terminals": "Cambia a la pestaña del terminal de la sesión que abres"},
	State: map[string]string{"granted": "Permitido", "denied": "No permitido", "unasked": "Sin preguntar"},
}
