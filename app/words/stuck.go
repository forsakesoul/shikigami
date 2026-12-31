package words

import "fmt"

// Stuck is the page for a shikigami that does not answer: what is known of why,
// and what can be done.
type Stuck struct {
	// The title, by how the last start went.
	Mute               func(seconds int) string
	Ended, Start, Lost string
	// Where it stood still, as far as that is known.
	At                        func(app string) string
	AtData, Unknown, Updating string
	CanSkip, Maybe            func(app string) string
	Skip                      func(app string) string
	Retry, Copy, Copied       string
	Looked, Checking          string
	Program, Data, AI, Update string
	// States is what was found, by what and state, or by the state alone.
	States  map[string]string
	Exit    func(code int) string
	Private string
	// Skipped is said of the app in the settings, with the way back.
	Skipped, Unskip string
}

var stuckZh = Stuck{
	Mute:  func(n int) string { return fmt.Sprintf("式神在运行，但 %d 秒没有回话", n) },
	Ended: "式神一启动就退出了", Start: "式神的程序启动不了", Lost: "和式神的连接断了",
	At: named("卡在%s这一步。"), AtData: "卡在读取式神自己的数据这一步。", Unknown: "查不出卡在哪一步。App 会自己重试。", Updating: "式神正在更新，装好以后 App 会自己连上。",
	CanSkip: func(app string) string { return "可以先跳过" + app + "，别的照常用。" }, Maybe: func(app string) string { return app + "现在也没有回应，可以先跳过它试试。" },
	Skip: named("先跳过%s"), Retry: "重试", Copy: "复制报告", Copied: "报告已复制",
	Looked: "刚才查了什么", Checking: "还在查…",
	Program: "式神的程序", Data: "式神的数据", AI: "写回复的 AI", Update: "更新",
	States: map[string]string{
		"program:ok": "能启动", "program:bad": "启动不了，或者没有回应", "data:mute": "没有读出来",
		"update:running": "正在更新", "update:idle": "没有在更新",
		"ready": "已登录", "signin": "没有登录，或者登录过期了", "approval": "在等管理员批准", "unclear": "查不到状态", "mute": "没有回应",
		"none": "没有找到能写回复的 AI", "gone": "这台电脑上没找到", "missing": "程序没有装，或者找不到", "key": "缺 key", "asleep": "没有在运行，或者没有模型",
	},
	Exit:    func(n int) string { return fmt.Sprintf("退出码 %d", n) },
	Private: "报告里没有人名、聊天名、账号和文件路径，可以直接贴给作者。",
	Skipped: "这次先跳过了，App 里看不到它的对话。重新打开 App 会再试", Unskip: "不跳过了",
}

var stuckEn = Stuck{
	Mute:  func(n int) string { return fmt.Sprintf("Shikigami is running but has not answered for %d seconds", n) },
	Ended: "Shikigami quits as soon as it starts", Start: "Shikigami cannot be started", Lost: "The connection to Shikigami was lost",
	At: named("It got stuck at %s."), AtData: "It got stuck while reading its own data.", Unknown: "Where it got stuck could not be found out. The app keeps trying.", Updating: "Shikigami is being updated. The app connects by itself afterwards.",
	CanSkip: named("You can skip %s for now and use everything else."), Maybe: named("%s does not answer either. Skipping it for now may help."),
	Skip: named("Skip %s for now"), Retry: "Try again", Copy: "Copy report", Copied: "Report copied",
	Looked: "What was checked", Checking: "Still checking…",
	Program: "The shikigami program", Data: "Shikigami's data", AI: "The AI that writes replies", Update: "Updates",
	States: map[string]string{
		"program:ok": "starts", "program:bad": "does not start, or does not answer", "data:mute": "could not be read",
		"update:running": "being installed", "update:idle": "none is being installed",
		"ready": "signed in", "signin": "not signed in, or not any more", "approval": "waits for an admin to approve it", "unclear": "its state could not be found out", "mute": "does not answer",
		"none": "no AI that can write replies was found", "gone": "not found on this computer", "missing": "its program is not installed, or not found", "key": "has no key", "asleep": "is not running, or has no model",
	},
	Exit:    func(n int) string { return fmt.Sprintf("exit code %d", n) },
	Private: "The report has no names, chats, accounts or file paths. You can send it to the author as it is.",
	Skipped: "Skipped for now, its chats do not show here. Reopening the app tries it again", Unskip: "Stop skipping",
}

var stuckJa = Stuck{
	Mute: func(n int) string {
		return fmt.Sprintf("式神は動いていますが、%d 秒間応答がありません", n)
	},
	Ended: "式神が起動してすぐに終了します", Start: "式神のプログラムを起動できません", Lost: "式神との接続が切れました",
	At: named("%s のところで止まっています。"), AtData: "式神自身のデータを読むところで止まっています。", Unknown: "どこで止まっているかは分かりませんでした。アプリが自動でつなぎ直します。", Updating: "式神を更新しています。終わるとアプリが自動でつながります。",
	CanSkip: named("%s をいったん飛ばせば、ほかはそのまま使えます。"), Maybe: named("%s も応答していません。いったん飛ばすとつながるかもしれません。"),
	Skip: named("%s をいったん飛ばす"), Retry: "再試行", Copy: "レポートをコピー", Copied: "レポートをコピーしました",
	Looked: "確認した内容", Checking: "確認しています…",
	Program: "式神のプログラム", Data: "式神のデータ", AI: "返信を書く AI", Update: "アップデート",
	States: map[string]string{
		"program:ok": "起動できます", "program:bad": "起動できないか、応答がありません", "data:mute": "読み取れませんでした",
		"update:running": "更新しています", "update:idle": "更新はしていません",
		"ready": "ログイン済み", "signin": "ログインしていないか、期限が切れています", "approval": "管理者の承認待ちです", "unclear": "状態を確認できませんでした", "mute": "応答がありません",
		"none": "返信を書ける AI が見つかりません", "gone": "このパソコンに見つかりません", "missing": "プログラムが入っていないか、見つかりません", "key": "キーがありません", "asleep": "動いていないか、モデルがありません",
	},
	Exit:    func(n int) string { return fmt.Sprintf("終了コード %d", n) },
	Private: "レポートには人の名前、チャット名、アカウント、ファイルの場所は入っていません。そのまま作者に送れます。",
	Skipped: "いったん飛ばしています。チャットはここに表示されません。アプリを開き直すともう一度試します", Unskip: "飛ばすのをやめる",
}

var stuckEs = Stuck{
	Mute: func(n int) string {
		return fmt.Sprintf("Shikigami está en marcha, pero lleva %d segundos sin responder", n)
	},
	Ended: "Shikigami se cierra nada más arrancar", Start: "No se puede arrancar Shikigami", Lost: "Se perdió la conexión con Shikigami",
	At: named("Se quedó parado en %s."), AtData: "Se quedó parado al leer sus propios datos.", Unknown: "No se ha podido saber dónde se quedó parado. La app lo sigue intentando.", Updating: "Shikigami se está actualizando. La app se conectará sola al terminar.",
	CanSkip: named("Puedes omitir %s por ahora y usar todo lo demás."), Maybe: named("%s tampoco responde. Omitirlo por ahora puede ayudar."),
	Skip: named("Omitir %s por ahora"), Retry: "Reintentar", Copy: "Copiar informe", Copied: "Informe copiado",
	Looked: "Qué se ha comprobado", Checking: "Comprobando…",
	Program: "El programa shikigami", Data: "Los datos de Shikigami", AI: "La IA que escribe respuestas", Update: "Actualizaciones",
	States: map[string]string{
		"program:ok": "arranca", "program:bad": "no arranca o no responde", "data:mute": "no se han podido leer",
		"update:running": "instalándose", "update:idle": "no se está instalando ninguna",
		"ready": "sesión iniciada", "signin": "sin sesión, o ya caducó", "approval": "espera la aprobación de un administrador", "unclear": "no se ha podido saber su estado", "mute": "no responde",
		"none": "no se ha encontrado ninguna IA que escriba respuestas", "gone": "no está en este ordenador", "missing": "su programa no está instalado o no se encuentra", "key": "no tiene clave", "asleep": "no está en marcha o no tiene modelo",
	},
	Exit:    func(n int) string { return fmt.Sprintf("código de salida %d", n) },
	Private: "El informe no lleva nombres, chats, cuentas ni rutas de archivos. Puedes enviarlo al autor tal cual.",
	Skipped: "Omitido por ahora: sus chats no aparecen aquí. Al reabrir la app se intenta de nuevo", Unskip: "No omitir",
}
