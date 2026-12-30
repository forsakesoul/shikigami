package words

// Menu is what only the menus say, and what is broken: they lead to the step
// that mends it.
type Menu struct {
	Help, Guide, News, Report, Choose string

	// A chat app that cannot be read, why that most likely is, and the step.
	Unread, SignIn func(app string) string
	Expired        string
}

var menuEn = Menu{
	Help: "Help", Guide: "How to use Shikigami", News: "What's new", Report: "Report a problem…", Choose: "Choose chats to cover…",
	Unread: func(app string) string { return app + " cannot be read" }, SignIn: func(app string) string { return "Sign in to " + app + " again" },
	Expired: "Most likely the sign-in has expired. Nobody answers there for now",
}

var menuZh = Menu{
	Help: "帮助", Guide: "使用说明", News: "更新内容", Report: "反馈问题…", Choose: "选要接管的对话…",
	Unread: func(app string) string { return "读不到" + han(app) }, SignIn: func(app string) string { return "重新登录" + han(app) },
	Expired: "多半是登录过期了，新消息暂时没有人回",
}

var menuJa = Menu{
	Help: "ヘルプ", Guide: "使い方", News: "新しくなったこと", Report: "問題を報告…", Choose: "対応するチャットを選ぶ…",
	Unread: func(app string) string { return app + " を読めません" }, SignIn: func(app string) string { return app + " にログインし直す" },
	Expired: "ログインの期限切れと思われます。今は新着に返信できません",
}

var menuEs = Menu{
	Help: "Ayuda", Guide: "Cómo se usa", News: "Novedades", Report: "Informar de un problema…", Choose: "Elegir chats que cubrir…",
	Unread: func(app string) string { return app + ": sin acceso" }, SignIn: func(app string) string { return "Volver a entrar en " + app },
	Expired: "Lo más probable es que haya caducado la sesión. De momento nadie responde ahí",
}

// han sets a name in Latin letters off from Chinese ones.
func han(name string) string {
	if name != "" && name[0] < 0x80 {
		return " " + name
	}
	return name
}
