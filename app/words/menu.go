package words

// Menu is what only the menus say, and what is broken: they lead to the step
// that mends it.
type Menu struct {
	Help, Guide, News, Report, Choose string

	// A chat app that cannot be read, why that most likely is, and the step.
	Unread, SignIn func(app string) string
	Expired        string

	// Watch opens the tab that shows on-call. Held says that on-call could not
	// move to the background, HeldHow what the user has to allow.
	Watch, Held, HeldHow, HeldSettings, HeldAgain string
}

var menuEn = Menu{
	Help: "Help", Guide: "How to use Shikigami", News: "What's new", Report: "Report a problem…", Choose: "Choose chats to cover…",
	Unread: func(app string) string { return app + " cannot be read" }, SignIn: func(app string) string { return "Sign in to " + app + " again" },
	Expired: "Most likely the sign-in has expired. Nobody answers there for now",
	Watch:   "Watch on-call", Held: "On-call could not move to the background",
	HeldHow:      "macOS is most likely waiting for your yes on this Mac. When a window says that Shikigami would like to access something, press Allow, then Try again. If no window is there, turn on everything under Shikigami in System Settings > Privacy & Security > Files & Folders. On-call goes on as before meanwhile.",
	HeldSettings: "Open System Settings", HeldAgain: "Try again",
}

var menuZh = Menu{
	Help: "帮助", Guide: "使用说明", News: "更新内容", Report: "反馈问题…", Choose: "选要接管的对话…",
	Unread: func(app string) string { return "读不到" + han(app) }, SignIn: func(app string) string { return "重新登录" + han(app) },
	Expired: "多半是登录过期了，新消息暂时没有人回",
	Watch:   "看值班", Held: "值班没能换到后台",
	HeldHow:      "多半是这台 Mac 在等你允许。看到「式神」想访问某个文件夹的窗口，点「允许」，再点「再试一次」。没看到窗口，就打开系统设置的「隐私与安全性 > 文件与文件夹」，把式神下面的开关都打开。值班现在照原来的方式运行，没有停。",
	HeldSettings: "打开系统设置", HeldAgain: "再试一次",
}

var menuJa = Menu{
	Help: "ヘルプ", Guide: "使い方", News: "新しくなったこと", Report: "問題を報告…", Choose: "対応するチャットを選ぶ…",
	Unread: func(app string) string { return app + " を読めません" }, SignIn: func(app string) string { return app + " にログインし直す" },
	Expired: "ログインの期限切れと思われます。今は新着に返信できません",
	Watch:   "当番の様子を見る", Held: "当番をバックグラウンドに移せませんでした",
	HeldHow:      "この Mac で macOS が許可を待っているようです。Shikigami がアクセスを求める画面が出たら「許可」を押し、「もう一度試す」を押してください。画面が見当たらないときは、システム設定の「プライバシーとセキュリティ > ファイルとフォルダ」で Shikigami の項目をすべてオンにしてください。それまで当番は今までどおり動きます。",
	HeldSettings: "システム設定を開く", HeldAgain: "もう一度試す",
}

var menuEs = Menu{
	Help: "Ayuda", Guide: "Cómo se usa", News: "Novedades", Report: "Informar de un problema…", Choose: "Elegir chats que cubrir…",
	Unread: func(app string) string { return app + ": sin acceso" }, SignIn: func(app string) string { return "Volver a entrar en " + app },
	Expired: "Lo más probable es que haya caducado la sesión. De momento nadie responde ahí",
	Watch:   "Ver la guardia", Held: "La guardia no pudo pasar a segundo plano",
	HeldHow:      "Lo más probable es que macOS espere tu permiso en este Mac. Cuando una ventana diga que Shikigami quiere acceder a algo, pulsa Permitir y luego Reintentar. Si no hay ninguna ventana, activa todo lo de Shikigami en Ajustes del Sistema > Privacidad y seguridad > Archivos y carpetas. Mientras tanto la guardia sigue como antes.",
	HeldSettings: "Abrir Ajustes del Sistema", HeldAgain: "Reintentar",
}

// han sets a name in Latin letters off from Chinese ones.
func han(name string) string {
	if name != "" && name[0] < 0x80 {
		return " " + name
	}
	return name
}
