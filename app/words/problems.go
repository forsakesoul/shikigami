package words

import "strconv"

// Problems is what the app says of the problems that sessions noted about
// Shikigami itself. The modes are in the order of the view.
type Problems struct {
	Title, Who  string
	Modes, Subs [3]string
	Waiting     func(n int) string
	Public      string
	SendAll     string
	Send, Drop  string
	Look, Less  string
	// About is how often it was met, and the issue that it is added to.
	About   func(times, same int) string
	Private string
	Failed  string
	Daily   func(n int) string
}

var problemsZh = Problems{
	Title: "遇到的问题", Who: "谁来报给作者", Modes: [3]string{"先给我看", "自动报", "只留本机"},
	Subs: [3]string{
		"AI 用式神时遇到的问题先记在这里，你点了才发",
		"新问题检查过没有私人内容就用你的 GitHub 账号发出，一天最多 3 条。检查可能有漏，拿不准的留给你看",
		"只记在这台电脑上，不发出去",
	},
	Waiting: func(n int) string { return strconv.Itoa(n) + " 个问题可以报给作者" },
	Public:  "会公开在 GitHub 上，用你的账号。认得的人名、群名、网址已去掉，发之前请再看一眼",
	SendAll: "全部发出", Send: "发出", Drop: "删掉", Look: "看内容", Less: "收起",
	About: func(times, same int) string {
		out := "遇到 " + strconv.Itoa(times) + " 次"
		if same > 0 {
			out += "，别人也报过，会补在 #" + strconv.Itoa(same) + " 下面"
		}
		return out
	},
	Private: "里面可能还有私人内容，请看过再发", Failed: "有的没确认发出去，再点一次不会重复",
	Daily: func(n int) string { return "有 " + strconv.Itoa(n) + " 个式神的问题可以报给作者" },
}

var problemsEn = Problems{
	Title: "Problems with Shikigami", Who: "Who reports them", Modes: [3]string{"I look first", "Automatic", "Keep here"},
	Subs: [3]string{
		"What your AI ran into while using Shikigami is noted here. It goes out when you click",
		"New ones without private details go out under your GitHub account, three a day at most. The check can miss something; doubtful ones wait for you",
		"Noted on this computer only. Nothing goes out",
	},
	Waiting: func(n int) string {
		if n == 1 {
			return "1 problem to report"
		}
		return strconv.Itoa(n) + " problems to report"
	},
	Public:  "Public on GitHub, under your account. Known names, groups and links are taken out; please look once more before you send",
	SendAll: "Send all", Send: "Send", Drop: "Delete", Look: "Show", Less: "Hide",
	About: func(times, same int) string {
		out := "Met once"
		if times > 1 {
			out = "Met " + strconv.Itoa(times) + " times"
		}
		if same > 0 {
			out += ". Others have it too: it is added to #" + strconv.Itoa(same)
		}
		return out
	},
	Private: "There may still be something private in it. Read it before you send", Failed: "Some may not have arrived. Sending again does not post twice",
	Daily: func(n int) string {
		if n == 1 {
			return "There is 1 problem with Shikigami to report"
		}
		return "There are " + strconv.Itoa(n) + " problems with Shikigami to report"
	},
}

var problemsJa = Problems{
	Title: "式神で起きた問題", Who: "誰が報告するか", Modes: [3]string{"先に確認", "自動", "手元だけ"},
	Subs: [3]string{
		"AI が式神を使っていて出会った問題をここに記録します。送るのはあなたが押したときだけです",
		"個人的な内容がないと確認できた新しい問題を、あなたの GitHub アカウントで送ります。1 日 3 件まで。確認には漏れがありえます。迷うものは送らずに残します",
		"このパソコンに記録するだけで、送信しません",
	},
	Waiting: func(n int) string { return "報告できる問題が " + strconv.Itoa(n) + " 件" },
	Public:  "GitHub にあなたのアカウントで公開されます。登録済みの名前、グループ名、リンクは除いてありますが、送る前にもう一度確認してください",
	SendAll: "すべて送る", Send: "送る", Drop: "削除", Look: "内容を見る", Less: "閉じる",
	About: func(times, same int) string {
		out := strconv.Itoa(times) + " 回発生"
		if same > 0 {
			out += "。ほかの人も報告済みのため、#" + strconv.Itoa(same) + " に追記します"
		}
		return out
	},
	Private: "個人的な内容が残っている可能性があります。読んでから送ってください", Failed: "届いたか確認できないものがあります。もう一度送っても重複しません",
	Daily: func(n int) string { return "報告できる式神の問題が " + strconv.Itoa(n) + " 件あります" },
}

var problemsEs = Problems{
	Title: "Problemas con Shikigami", Who: "Quién los envía", Modes: [3]string{"Los miro antes", "Automático", "Solo aquí"},
	Subs: [3]string{
		"Aquí se anota lo que tu IA encontró al usar Shikigami. Solo se envía cuando pulsas",
		"Los nuevos sin datos privados se envían con tu cuenta de GitHub, tres al día como mucho. La revisión puede fallar; los dudosos te esperan",
		"Solo se anotan en este ordenador. No se envía nada",
	},
	Waiting: func(n int) string {
		if n == 1 {
			return "1 problema por enviar"
		}
		return strconv.Itoa(n) + " problemas por enviar"
	},
	Public:  "Serán públicos en GitHub, con tu cuenta. Se quitan los nombres, grupos y enlaces conocidos; échales un vistazo antes de enviar",
	SendAll: "Enviar todos", Send: "Enviar", Drop: "Eliminar", Look: "Ver", Less: "Ocultar",
	About: func(times, same int) string {
		out := "Ocurrió una vez"
		if times > 1 {
			out = "Ocurrió " + strconv.Itoa(times) + " veces"
		}
		if same > 0 {
			out += ". A otros también les pasa: se añade a #" + strconv.Itoa(same)
		}
		return out
	},
	Private: "Puede que quede algo privado. Léelo antes de enviar", Failed: "Quizá alguno no llegó. Enviar otra vez no lo duplica",
	Daily: func(n int) string {
		if n == 1 {
			return "Hay 1 problema con Shikigami por enviar"
		}
		return "Hay " + strconv.Itoa(n) + " problemas con Shikigami por enviar"
	},
}
