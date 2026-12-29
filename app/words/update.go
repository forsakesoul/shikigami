package words

// Update is what is said about new versions.
type Update struct {
	Title, Auto, AutoSub     string
	App, Latest, Renewing    string
	IsOut, Waits             func(version string) string
	Stuck                    string
	LastCheck, Never, Failed string
	Check, Checking          string
	Ready, Found, Updated    func(version string) string
	Restart, Do, Close       string
	// News is what a version of the app brought, in a sentence or two. What is
	// merged before its version is known stands under "next".
	News map[string]string
}

var updateEn = Update{
	Title: "Updates", Auto: "Update automatically", AutoSub: "New versions of the app and of Shikigami are installed by themselves, when nothing is being written or sent.",
	App: "App", Latest: "up to date", Renewing: "being updated",
	IsOut: func(v string) string { return v + " is out" }, Waits: func(v string) string { return v + " is installed and starts when the app reopens" },
	Stuck:     "could not update itself; Check now tries again",
	LastCheck: "Last check", Never: "Not yet", Failed: "The last try did not work. Check the network, then try again.",
	Check: "Check now", Checking: "Checking and updating…",
	Ready: func(v string) string { return v + " is installed" }, Found: func(v string) string { return v + " is out" }, Updated: func(v string) string { return "Updated to " + v },
	Restart: "Reopen", Do: "Update", Close: "Close",
	News: map[string]string{
		"0.22.0": "What cannot go on without you now comes down from the top of the screen. Daily reports show what was finished later. The iPhone keeps the number in the Dynamic Island. The app and Shikigami keep themselves up to date.",
	},
}

var updateZh = Update{
	Title: "更新", Auto: "自动更新", AutoSub: "App 和式神有新版就自己装好，会避开正在写稿和发消息的时候。",
	App: "App", Latest: "已是最新", Renewing: "正在更新",
	IsOut: func(v string) string { return "有新版 " + v }, Waits: func(v string) string { return "新版 " + v + " 已装好，重新打开后生效" },
	Stuck:     "自动更新没成功，点「检查更新」再试一次",
	LastCheck: "上次检查", Never: "还没查过", Failed: "刚才没更新成功，看看网络，再试一次。",
	Check: "检查更新", Checking: "正在检查和更新…",
	Ready: func(v string) string { return "新版 " + v + " 已装好" }, Found: func(v string) string { return "有新版 " + v }, Updated: func(v string) string { return "已更新到 " + v },
	Restart: "重新打开", Do: "更新", Close: "关闭",
	News: map[string]string{
		"0.22.0": "要你定的事会从屏幕顶上展开，日报会标上后来做完的事，iPhone 的灵动岛会留着件数，App 和式神以后自己保持最新。",
	},
}

var updateJa = Update{
	Title: "アップデート", Auto: "自動アップデート", AutoSub: "アプリと式神の新しい版を自動で入れます。返信の作成中や送信中は避けます。",
	App: "アプリ", Latest: "最新です", Renewing: "更新しています",
	IsOut: func(v string) string { return v + " が出ています" }, Waits: func(v string) string {
		return v + " をインストール済み。開き直すと切り替わります"
	},
	Stuck:     "自動で更新できませんでした。「今すぐ確認」でもう一度試せます",
	LastCheck: "前回の確認", Never: "まだ確認していません", Failed: "更新できませんでした。ネットワークを確かめて、もう一度お試しください。",
	Check: "今すぐ確認", Checking: "確認して更新しています…",
	Ready: func(v string) string { return v + " インストール済み" }, Found: func(v string) string { return v + " が出ています" }, Updated: func(v string) string { return v + " に更新しました" },
	Restart: "開き直す", Do: "アップデート", Close: "閉じる",
	News: map[string]string{
		"0.22.0": "あなたの判断が要ることは画面の上端に出ます。日報には後から終わったことも記されます。iPhone では Dynamic Island に件数が残ります。アプリと式神は自動で最新に保たれます。",
	},
}

var updateEs = Update{
	Title: "Actualizaciones", Auto: "Actualizar automáticamente", AutoSub: "Las versiones nuevas de la app y de Shikigami se instalan solas, cuando no se está escribiendo ni enviando nada.",
	App: "App", Latest: "al día", Renewing: "actualizándose",
	IsOut: func(v string) string { return "ya salió la " + v }, Waits: func(v string) string { return "la " + v + " está instalada y empieza al reabrir la app" },
	Stuck:     "no se pudo actualizar solo; Buscar ahora lo intenta otra vez",
	LastCheck: "Última búsqueda", Never: "Todavía ninguna", Failed: "El último intento falló. Revisa la red e inténtalo de nuevo.",
	Check: "Buscar ahora", Checking: "Buscando y actualizando…",
	Ready: func(v string) string { return "La " + v + " está instalada" }, Found: func(v string) string { return "Ya salió la " + v }, Updated: func(v string) string { return "Actualizada a la " + v },
	Restart: "Reabrir", Do: "Actualizar", Close: "Cerrar",
	News: map[string]string{
		"0.22.0": "Lo que no puede seguir sin ti baja desde el borde superior de la pantalla. Los informes diarios indican lo que se terminó después. En el iPhone, la Dynamic Island conserva el número. La app y Shikigami se mantienen al día por su cuenta.",
	},
}
