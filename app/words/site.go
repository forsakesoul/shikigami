package words

// SignIn is for a session that wants to sign in to a website: the request, the
// question before the yes, and the row in the list of what is allowed.
type SignIn struct {
	Wants             func(session, host string) string
	OnMac             string // instead of the button, where it cannot be agreed to
	Title             func(host string) string
	Website, Account  string
	Frame             func(host string) string
	Asks              string
	Choices           [4]string // once, today, always, the project
	Subs              [4]string
	Guarded, NoFolder string
	Yes, Done         string
	Row               func(host string) string
	RowAll, RowAllSub string
	// Prove stands in the panel of the system, as in Same.
	Prove  func(host, project, choice string) string
	NotYou string
}

var signInZh = SignIn{
	Wants: func(session, host string) string { return session + " 想登录 " + host }, OnMac: "在 Mac 上同意",
	Title: func(host string) string { return "让会话登录 " + host + "？" }, Website: "网站", Account: "账号",
	Frame: func(host string) string { return "登录框在 " + host }, Asks: "会话说",
	Choices: [4]string{"这一次", "今天", "以后都行", "整个项目"},
	Subs: [4]string{
		"只给这个会话登一次，半小时内有效。",
		"今天之内，这个项目的会话都能用这个账号登这个网站。",
		"这个项目的会话以后都能用这个账号登这个网站。90 天没用就失效，随时能收回。",
		"这个项目的会话以后登别的网站也不用问，新网站第一次登会写进日报。跟钱或密码有关的网站除外。90 天没用就失效，随时能收回。",
	},
	Guarded: "跟钱或密码有关的网站只能一次一次同意。", NoFolder: "这个会话不在哪个项目里，只能同意这一次。",
	Yes: "同意登录", Done: "已同意，会话会接着登录",
	Row: func(host string) string { return "登录 " + host }, RowAll: "登录网站", RowAllSub: "跟钱或密码有关的除外",
	Prove: func(host, project, choice string) string {
		switch choice {
		case "once":
			return "让会话登录一次 " + short(host)
		case "today":
			return "让「" + short(project) + "」的会话今天登录 " + short(host)
		case "always":
			return "让「" + short(project) + "」的会话以后都能登录 " + short(host)
		}
		return "让「" + short(project) + "」的会话登录网站，不再一个个问"
	},
	NotYou: sameZh.NotYou,
}

var signInEn = SignIn{
	Wants: func(session, host string) string { return session + " wants to sign in to " + host }, OnMac: "Agree on the Mac",
	Title: func(host string) string { return "Let the session sign in to " + host + "?" }, Website: "Website", Account: "Account",
	Frame: func(host string) string { return "The form is on " + host }, Asks: "The session says",
	Choices: [4]string{"Once", "Today", "Always", "Whole project"},
	Subs: [4]string{
		"This session signs in once, within half an hour.",
		"Until the end of today, every session in this project can sign in to this site with this account.",
		"Every session in this project can sign in to this site with this account from now on. It ends after 90 days without use, and you can take it back at any time.",
		"Sessions in this project can sign in to other sites too without asking. The first time at a new site is in the daily report. Sites with money or passwords are left out. It ends after 90 days without use, and you can take it back at any time.",
	},
	Guarded: "For sites with money or passwords you agree to one time only.", NoFolder: "This session is not in a project, so you agree to one time only.",
	Yes: "Let it sign in", Done: "Agreed. The session goes on to sign in",
	Row: func(host string) string { return "Sign in to " + host }, RowAll: "Sign in to websites", RowAllSub: "except those with money or passwords",
	Prove: func(host, project, choice string) string {
		switch choice {
		case "once":
			return "let a session sign in once to " + short(host)
		case "today":
			return "let sessions in “" + short(project) + "” sign in to " + short(host) + " today"
		case "always":
			return "let sessions in “" + short(project) + "” always sign in to " + short(host)
		}
		return "let sessions in “" + short(project) + "” sign in to websites without asking for each"
	},
	NotYou: sameEn.NotYou,
}

var signInJa = SignIn{
	Wants: func(session, host string) string {
		return session + " が " + host + " へのログインを求めています"
	}, OnMac: "Mac で承認してください",
	Title: func(host string) string { return host + " へのログインを許可しますか？" }, Website: "サイト", Account: "アカウント",
	Frame: func(host string) string { return "フォームは " + host + " にあります" }, Asks: "セッションの説明",
	Choices: [4]string{"今回だけ", "今日", "今後も", "プロジェクト全体"},
	Subs: [4]string{
		"このセッションが 30 分以内に 1 回だけログインします。",
		"今日のうちは、このプロジェクトのどのセッションも、このアカウントでこのサイトにログインできます。",
		"今後、このプロジェクトのどのセッションも、このアカウントでこのサイトにログインできます。90 日使わないと無効になり、いつでも取り消せます。",
		"このプロジェクトのセッションは、ほかのサイトにも確認なしでログインできます。新しいサイトへの初回は日報に載ります。お金やパスワードに関わるサイトは除きます。90 日使わないと無効になり、いつでも取り消せます。",
	},
	Guarded: "お金やパスワードに関わるサイトは、1 回ずつの承認だけです。", NoFolder: "このセッションはプロジェクトに属していないため、今回だけ承認できます。",
	Yes: "ログインを許可", Done: "承認しました。セッションがログインを続けます",
	Row: func(host string) string { return host + " へのログイン" }, RowAll: "サイトへのログイン", RowAllSub: "お金やパスワードに関わるサイトを除く",
	Prove: func(host, project, choice string) string {
		switch choice {
		case "once":
			return short(host) + " への 1 回のログインを許可"
		case "today":
			return "「" + short(project) + "」のセッションに今日の " + short(host) + " へのログインを許可"
		case "always":
			return "「" + short(project) + "」のセッションに今後の " + short(host) + " へのログインを許可"
		}
		return "「" + short(project) + "」のセッションに、確認なしのサイトへのログインを許可"
	},
	NotYou: sameJa.NotYou,
}

var signInEs = SignIn{
	Wants: func(session, host string) string { return session + " quiere iniciar sesión en " + host }, OnMac: "Acéptalo en el Mac",
	Title: func(host string) string { return "¿Dejar que la sesión entre en " + host + "?" }, Website: "Sitio", Account: "Cuenta",
	Frame: func(host string) string { return "El formulario está en " + host }, Asks: "La sesión dice",
	Choices: [4]string{"Una vez", "Hoy", "Siempre", "Todo el proyecto"},
	Subs: [4]string{
		"Esta sesión entra una sola vez, en la próxima media hora.",
		"Hasta el final de hoy, todas las sesiones de este proyecto pueden entrar en este sitio con esta cuenta.",
		"Desde ahora, todas las sesiones de este proyecto pueden entrar en este sitio con esta cuenta. Caduca tras 90 días sin uso y puedes retirarlo cuando quieras.",
		"Las sesiones de este proyecto pueden entrar también en otros sitios sin preguntar. La primera vez en un sitio nuevo sale en el informe diario. Quedan fuera los sitios con dinero o contraseñas. Caduca tras 90 días sin uso y puedes retirarlo cuando quieras.",
	},
	Guarded: "En sitios con dinero o contraseñas solo se acepta una vez cada vez.", NoFolder: "Esta sesión no está en ningún proyecto, así que solo puedes aceptar esta vez.",
	Yes: "Dejar que entre", Done: "Aceptado. La sesión sigue con el inicio de sesión",
	Row: func(host string) string { return "Iniciar sesión en " + host }, RowAll: "Iniciar sesión en sitios web", RowAllSub: "salvo los de dinero o contraseñas",
	Prove: func(host, project, choice string) string {
		switch choice {
		case "once":
			return "dejar que una sesión entre una vez en " + short(host)
		case "today":
			return "dejar que las sesiones de «" + short(project) + "» entren hoy en " + short(host)
		case "always":
			return "dejar que las sesiones de «" + short(project) + "» entren siempre en " + short(host)
		}
		return "dejar que las sesiones de «" + short(project) + "» entren en sitios web sin preguntar por cada uno"
	},
	NotYou: sameEs.NotYou,
}
