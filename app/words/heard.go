package words

// Heard is what is said of people the user only hears about.
type Heard struct {
	Title, Only, OnlySub, Told, Via string
	Reach                           func(name string) string // whom to ask
	By                              func(name string) string
	Through                         func(name string) string // those one hears about from somebody
	Kinds                           map[string]string
	Due                             func(day string) string
	Kept, IsKnown, Drop             string
	Keep, KeepSub                   string
}

var heardZh = Heard{
	Title: "听说过的人", Only: "只听说过", OnlySub: "你没有直接联系过，下面都是别人转述的。", Told: "别人怎么说", Via: "找谁问",
	Reach: named("通过%s联系"), By: named("据%s说"), Through: named("通过%s听说的人"),
	Kinds: map[string]string{"todo": "要做", "did": "做了"}, Due: named("%s 到期"), Kept: "已办好",
	IsKnown: "是我认识的人", Drop: "不要记这个人",
	Keep: "记下听说过的人", KeepSub: "聊天里有人转述没跟你说过话的人，两次以上就记下来，写明是谁说的。飞书跟着梳理一起读；其他软件和邮件跟着「日程」，只看带日期的消息，微信还只看你选了要梳理的人。只存在这台电脑上。",
}

var heardEn = Heard{
	Title: "People you hear about", Only: "Only heard about", OnlySub: "You were never in touch directly. All of this was passed on by others.", Told: "What others say", Via: "Whom to ask",
	Reach: named("Reach them through %s"), By: named("According to %s"), Through: named("Heard about from %s"),
	Kinds: map[string]string{"todo": "To do", "did": "Did"}, Due: named("Due %s"), Kept: "It is done",
	IsKnown: "I know this person", Drop: "Do not keep this person",
	Keep: "Note people you hear about", KeepSub: "When a chat passes on words of somebody you never talked to, twice or more, they are noted with who said so. Lark is read together with the learning; other apps and mail together with Dates, and only messages with a date in them, in WeChat only from the people you picked for learning. It stays on this computer.",
}

var heardJa = Heard{
	Title: "話に聞く人", Only: "話に聞いただけ", OnlySub: "直接やり取りしたことはありません。以下はすべて人づてに聞いた内容です。", Told: "聞いた内容", Via: "聞く相手",
	Reach: named("%sさん経由で連絡"), By: named("%sさんによると"), Through: named("%sさんから聞いた人"),
	Kinds: map[string]string{"todo": "依頼", "did": "対応済み"}, Due: named("%s まで"), Kept: "済んだ",
	IsKnown: "知っている人", Drop: "この人を記録しない",
	Keep: "話に聞く人を記録", KeepSub: "直接話したことのない人の話がチャットで 2 回以上伝えられると、誰から聞いたかと一緒に記録します。Lark は学習と一緒に、ほかのアプリとメールは「予定」と一緒に日付のあるメッセージだけを読みます。WeChat は学習に選んだ人だけです。このパソコンにだけ保存します。",
}

var heardEs = Heard{
	Title: "Personas de las que oyes hablar", Only: "Solo de oídas", OnlySub: "Nunca has hablado directamente con esta persona. Todo esto lo contaron otros.", Told: "Lo que cuentan", Via: "A quién preguntar",
	Reach: named("Contacto a través de %s"), By: named("Según %s"), Through: named("Personas de las que habla %s"),
	Kinds: map[string]string{"todo": "Por hacer", "did": "Hecho"}, Due: named("Para el %s"), Kept: "Ya está",
	IsKnown: "Conozco a esta persona", Drop: "No guardar a esta persona",
	Keep: "Anotar a personas de las que oyes hablar", KeepSub: "Si en un chat te cuentan dos veces o más algo de alguien con quien nunca has hablado, se anota junto con quién lo dijo. Lark se lee junto con el aprendizaje; las demás apps y el correo, junto con Fechas y solo los mensajes con fecha; en WeChat, solo de las personas que elegiste para aprender. No sale de este ordenador.",
}
