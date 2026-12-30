package words

import "strconv"

// Heard is what is said of people the user only hears about.
type Heard struct {
	Title, Only, OnlySub, Told, Side, Does, Name, Via  string
	Reach                                              func(name string) string // whom to ask
	By                                                 func(name string) string
	Through                                            func(name string) string // those one hears about from somebody
	Count                                              func(n int) string
	Kinds                                              map[string]string
	Promised                                           func(day string) string
	Kept, NotKept, Same, Apart, IsKnown, NotThem, Drop string
	From, FromSub                                      string
	In                                                 func(app string) string
	WeChat, LarkSub, DatesSub                          string
}

var heardZh = Heard{
	Title: "听说过的人", Only: "只听说过", OnlySub: "你没有直接联系过，下面都是别人转述的。", Told: "别人怎么说", Side: "哪边的", Does: "管什么", Name: "名字", Via: "找谁问",
	Reach: named("通过%s联系"), By: named("据%s说"), Through: named("通过%s听说的人"), Count: func(n int) string { return "听说过的人 " + strconv.Itoa(n) },
	Kinds: map[string]string{"wanted": "要做", "did": "做了"}, Promised: named("答应 %s"), Kept: "办好了", NotKept: "还没办好",
	Same: "跟另一位是同一个人", Apart: "拆开", IsKnown: "是我认识的人", NotThem: "不是这个人", Drop: "不要记这个人",
	From: "听说过的人", FromSub: "聊天里有人转述没跟你说过话的人，两次以上就记下来，写明是谁说的。只存在这台电脑上。", In: named("从%s里记"),
	WeChat: "只看你点名学习的人转述的", LarkSub: "跟着飞书的学习一起读", DatesSub: "跟着「日程」一起读，那里没打开就不读",
}

var heardEn = Heard{
	Title: "People you hear about", Only: "Only heard about", OnlySub: "You were never in touch directly. All of this was passed on by others.", Told: "What others say", Side: "Company or team", Does: "Looks after", Name: "Name", Via: "Whom to ask",
	Reach: named("Reach them through %s"), By: named("According to %s"), Through: named("Heard about from %s"), Count: func(n int) string { return "Heard about: " + strconv.Itoa(n) },
	Kinds: map[string]string{"wanted": "To do", "did": "Did"}, Promised: named("Promised for %s"), Kept: "It is done", NotKept: "Not done yet",
	Same: "Same person as", Apart: "Take apart", IsKnown: "I know this person", NotThem: "Somebody else", Drop: "Do not keep this person",
	From: "People you hear about", FromSub: "When a chat passes on words of somebody you never talked to, twice or more, they are noted with who said so. It stays on this computer.", In: named("Note them from %s"),
	WeChat: "Only what the people you picked for learning pass on", LarkSub: "Read together with the learning in Lark", DatesSub: "Read together with Dates; not read while that is off",
}

var heardJa = Heard{
	Title: "話に聞く人", Only: "話に聞いただけ", OnlySub: "直接やり取りしたことはありません。以下はすべて人づてに聞いた内容です。", Told: "聞いた内容", Side: "所属", Does: "担当", Name: "名前", Via: "聞く相手",
	Reach: named("%sさん経由で連絡"), By: named("%sさんによると"), Through: named("%sさんから聞いた人"), Count: func(n int) string { return "話に聞く人 " + strconv.Itoa(n) },
	Kinds: map[string]string{"wanted": "依頼", "did": "対応済み"}, Promised: named("%s の約束"), Kept: "済んだ", NotKept: "まだ",
	Same: "別の人と同一人物", Apart: "分ける", IsKnown: "知っている人", NotThem: "この人ではない", Drop: "この人を記録しない",
	From: "話に聞く人", FromSub: "直接話したことのない人の話がチャットで 2 回以上伝えられると、誰から聞いたかと一緒に記録します。このパソコンにだけ保存します。", In: named("%s から記録"),
	WeChat: "学習に選んだ人が伝えた内容だけ", LarkSub: "Lark の学習と一緒に読みます", DatesSub: "「予定」と一緒に読みます。オフの間は読みません",
}

var heardEs = Heard{
	Title: "Personas de las que oyes hablar", Only: "Solo de oídas", OnlySub: "Nunca has hablado directamente con esta persona. Todo esto lo contaron otros.", Told: "Lo que cuentan", Side: "Empresa o equipo", Does: "Se ocupa de", Name: "Nombre", Via: "A quién preguntar",
	Reach: named("Contacto a través de %s"), By: named("Según %s"), Through: named("Personas de las que habla %s"), Count: func(n int) string { return "De oídas: " + strconv.Itoa(n) },
	Kinds: map[string]string{"wanted": "Por hacer", "did": "Hecho"}, Promised: named("Prometido para el %s"), Kept: "Ya está", NotKept: "Aún no",
	Same: "Es la misma persona que", Apart: "Separar", IsKnown: "Conozco a esta persona", NotThem: "Es otra persona", Drop: "No guardar a esta persona",
	From: "Personas de las que oyes hablar", FromSub: "Si en un chat te cuentan dos veces o más algo de alguien con quien nunca has hablado, se anota junto con quién lo dijo. No sale de este ordenador.", In: named("Anotar desde %s"),
	WeChat: "Solo lo que cuentan las personas que elegiste para aprender", LarkSub: "Se lee junto con el aprendizaje de Lark", DatesSub: "Se lee junto con Fechas; si está apagado, no se lee",
}
