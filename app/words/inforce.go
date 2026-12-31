package words

import "strconv"

// InForce is the page of the rules in force now. From names who a rule is from,
// Off says after it that these do not show.
type InForce struct {
	Title, Sub, Find, Off, None, Whole string
	Scopes                             [4]string // all, for everything, by chat, by person
	From                               map[string]string
	More, Here                         func(n int) string
	Hour                               func(most int) string
	Tag, Decides                       func(string) string
	Learnt                             func(n int) string
	Trusts, NoTrust, Speaks, Quiet     string
	Hours                              func(from, to int) string
	Right, Wrong                       string
	// Learned and Usual are of one rule, where From heads them all.
	Learned, Usual string
	// OnMac: a phone does not get the rules about people.
	OnMac string
	// Agreed names the session that suggested a delegate, NotNow says that they
	// are left alone in the quiet hours.
	Agreed, NotNow func(string) string
}

func quietHours(format string) func(from, to int) string {
	return func(from, to int) string {
		at := func(h int) string { return strconv.Itoa(h) + ":00" }
		return at(from) + format + at(to)
	}
}

func numbered(before, after string) func(int) string {
	return func(n int) string { return before + strconv.Itoa(n) + after }
}

func perHour(none, before, after string) func(int) string {
	return func(n int) string {
		if n == 0 {
			return none
		}
		return before + strconv.Itoa(n) + after
	}
}

var inForceZh = InForce{
	Title: "现在生效的规则", Sub: "你定的、AI 学来的、会话写的，都在这里看和撤", Find: "搜规则、聊天或人", Off: "没显示", None: "没有这样的规则", Whole: "看全部规则",
	Scopes: [4]string{"全部", "全局", "按聊天", "按人"},
	From:   map[string]string{"user": "你定的", "ai": "AI 学来的", "session": "会话写的", "default": "默认的", "unknown": "没记下是谁定的"},
	More:   numbered("再看 ", " 处"), Here: numbered("看这里生效的全部规则（", " 条）"),
	Hour: perHour("发送条数不限", "一小时最多发 ", " 条"),
	Tag:  func(x string) string { return "标签「" + x + "」的人" }, Decides: func(x string) string { return "由 " + x + " 替你决定" },
	Learnt: numbered("从你的 ", " 条消息里学的"),
	Trusts: "托的事，AI 直接替你答应", NoTrust: "「信任所有同事」不包括这个人", Speaks: "在这里怎么说话", Quiet: "安静时间，能等的不响", Hours: quietHours(" 到 "),
	Right: "没错", Wrong: "不对", Learned: "AI 学来的", Usual: "默认的",
	OnMac:  "关于人的规则不发到手机，在 Mac 上看",
	Agreed: func(x string) string { return "「" + x + "」会话提的，你同意的" }, NotNow: func(h string) string { return "安静时间（" + h + "）里先不去问，过了再问" },
}

var inForceEn = InForce{
	Title: "Rules in force", Sub: "Set by you, learned by the AI or written by a session: see and take them back here", Find: "Search rules, chats or people", Off: "hidden", None: "No such rule", Whole: "Show all rules",
	Scopes: [4]string{"All", "Everywhere", "By chat", "By person"},
	From:   map[string]string{"user": "Set by you", "ai": "Learned by the AI", "session": "Written by a session", "default": "Defaults", "unknown": "Not noted who set it"},
	More:   numbered("Show ", " more"), Here: numbered("All rules in force here (", ")"),
	Hour: perHour("No limit on messages", "At most ", " messages an hour"),
	Tag:  named2("People tagged ", ""), Decides: func(x string) string { return "Decided for you by " + x },
	Learnt: numbered("Learned from ", " of your messages"),
	Trusts: "The AI agrees to what they ask for you", NoTrust: "Left out of “Trust all colleagues”", Speaks: "How you write here", Quiet: "Quiet hours, what can wait makes no sound", Hours: quietHours(" to "),
	Right: "Right", Wrong: "Wrong", Learned: "Learned by the AI", Usual: "Default",
	OnMac:  "Rules about people are not sent to the phone. See them on the Mac",
	Agreed: func(x string) string { return "Suggested by the session “" + x + "”, agreed by you" }, NotNow: func(h string) string { return "They are not asked in the quiet hours (" + h + "), only after" },
}

var inForceJa = InForce{
	Title: "有効なルール", Sub: "自分で決めたもの、AI が覚えたもの、セッションが書いたものを確認して取り消せます", Find: "ルール、チャット、人を検索", Off: "非表示", None: "該当するルールはありません", Whole: "すべてのルールを見る",
	Scopes: [4]string{"すべて", "全体", "チャット別", "人別"},
	From:   map[string]string{"user": "自分で設定", "ai": "AI が覚えた", "session": "セッションが書いた", "default": "初期設定", "unknown": "設定した人の記録なし"},
	More:   numbered("あと ", " か所を見る"), Here: numbered("ここで有効なルールをすべて見る（", " 件）"),
	Hour: perHour("送信数は無制限", "1 時間に最大 ", " 件"),
	Tag:  func(x string) string { return "タグ「" + x + "」の人" }, Decides: func(x string) string { return x + " が代わりに決めます" },
	Learnt: numbered("あなたのメッセージ ", " 件から学習"),
	Trusts: "頼まれたことに AI が直接返事します", NoTrust: "「同僚全員を信頼」に含まれません", Speaks: "ここでの書き方", Quiet: "静かな時間。急がないものは鳴りません", Hours: quietHours(" から "),
	Right: "合っている", Wrong: "違う", Learned: "AI が覚えた", Usual: "初期設定",
	OnMac:  "人についてのルールはスマートフォンには送られません。Mac で確認できます",
	Agreed: func(x string) string { return "セッション「" + x + "」が提案し、あなたが承認" }, NotNow: func(h string) string {
		return "静かな時間（" + h + "）には聞かず、過ぎてから聞きます"
	},
}

var inForceEs = InForce{
	Title: "Reglas en vigor", Sub: "Las que pusiste tú, las que aprendió la IA y las que escribió una sesión: aquí se ven y se quitan", Find: "Buscar reglas, chats o personas", Off: "ocultas", None: "No hay ninguna regla así", Whole: "Ver todas las reglas",
	Scopes: [4]string{"Todas", "Generales", "Por chat", "Por persona"},
	From:   map[string]string{"user": "Puestas por ti", "ai": "Aprendidas por la IA", "session": "Escritas por una sesión", "default": "Predeterminadas", "unknown": "No consta quién"},
	More:   numbered("Ver ", " más"), Here: numbered("Todas las reglas en vigor aquí (", ")"),
	Hour: perHour("Sin límite de mensajes", "Como mucho ", " mensajes por hora"),
	Tag:  named2("Personas con la etiqueta ", ""), Decides: func(x string) string { return "Decide por ti: " + x },
	Learnt: numbered("Aprendido de ", " mensajes tuyos"),
	Trusts: "La IA acepta por ti lo que pide", NoTrust: "Fuera de «Confiar en todos los compañeros»", Speaks: "Cómo escribes aquí", Quiet: "Horas de silencio: lo que puede esperar no suena", Hours: quietHours(" a "),
	Right: "Correcto", Wrong: "No es así", Learned: "Lo aprendió la IA", Usual: "Predeterminado",
	OnMac:  "Las reglas sobre personas no se envían al teléfono. Míralas en el Mac",
	Agreed: func(x string) string { return "Propuesto por la sesión «" + x + "» y aceptado por ti" }, NotNow: func(h string) string { return "En las horas de silencio (" + h + ") no se les pregunta, solo después" },
}
