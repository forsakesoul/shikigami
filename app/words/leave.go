package words

import "time"

// Leave is the part of the Dates page about the user's own leave and those of
// colleagues, and the windows that set them.
type Leave struct {
	Title, Mine, Others string
	None, NoneSub       string
	Set, Edit, Soon     string
	Marked, Unmarked    string
	// Opening is how a message sent now begins, Bare without a mark, MarkFrom
	// from when on it says so, But for how many it never does.
	Opening, MarkFrom func(string) string
	Bare              string
	But               func(n int) string
	StartNow, Started string
	// NotCover: nothing is covered, and a leave does not switch that on.
	NotCover, CoveredAll, Choose string
	Covered                      func(n int) string
	NoOthers, Add, Days, IsBack  string
	Until                        func(day, back string) string
	Kept                         func(n int) string

	// The window for the user's own.
	SetTitle, When         string
	Quick                  [4]string // today, tomorrow, next week, a week from tomorrow
	Length                 func(days int) string
	PickDays, Over, TooFar string
	Who                    string
	Usual, Name, Wait      string
	Cancel                 string
	Cancelled              func(string) string
	// UsualSub is above those who decide anyway, NobodyYet instead of them.
	UsualSub, NobodyYet, NameSub, WaitSub, AloneSub string
	Everything, Group, Project, WaitThere           string
	Somebody, One, Drop                             string
	GraveToo, GraveSub                              string
	Mark, MarkSub, Next                             string
	// The window for a colleague's.
	AddTitle, Person, Save string
	Changed                func(name string) string
	// Menu is the item in the menus, On the same while a leave is set.
	Menu string
	On   func(days string) string
	// Day is a day without its weekday.
	Day func(time.Time) string
}

func (x Leave) Span(from, to time.Time) string {
	if a, b := x.Day(from), x.Day(to); a != b {
		return a + " – " + b
	}
	return x.Day(from)
}

var leaveZh = Leave{
	Opening: named("现在发出去的消息开头：%s"), Bare: "现在发出去的消息开头没有标记", MarkFrom: named("%s起才带标记"), But: oneOrMany("另有 1 处单独设成不带", "另有 %d 处单独设成不带"), StartNow: "现在就开始", Started: "休假从今天开始",
	Title: "休假", Mine: "我的休假", Others: "同事的休假",
	None: "没有设休假", NoneSub: "哪几天不在、这几天的事谁替你定，先在这里设好",
	Set: "设休假…", Edit: "修改…", Soon: "还没开始", Marked: "替你发的消息会写明休假中", Unmarked: "替你发的消息不写休假",
	NotCover: "没有接管任何聊天，休假时不会自动回消息", CoveredAll: "接管都开着，休假时照常回", Choose: "去选要接管的聊天", Covered: oneOrMany("现在接管着 1 个对话，休假时照常回", "现在接管着 %d 个对话，休假时照常回"),
	NoOthers: "没有同事在休假", Add: "加一位…", Days: "改日期…", IsBack: "回来了",
	Until: func(d, b string) string { return d + "，" + b + "回来上班" }, Kept: oneOrMany("有 1 件事等人回来再说", "有 %d 件事等人回来再说"),
	SetTitle: "设休假", When: "哪几天", Quick: [4]string{"今天", "明天", "下周", "明天起一周"}, Length: oneOrMany("一天", "共 %d 天"),
	PickDays: "点第一天，再点最后一天。只休一天就点两下", Over: "这几天已经过了", TooFar: "最多设到 120 天以后",
	Who: "这几天的事谁替你定", Usual: "按平时", Name: "指定人", Wait: "等我回来", Cancel: "取消休假", Cancelled: fixed("休假取消了"),
	UsualSub: "平时由他们定，其余的等你回来", NobodyYet: "没设过，都等你回来", NameSub: "没写到的按平时的设置", WaitSub: "平时由别人定的这几天也都等你",
	AloneSub:   "按你在各聊天里设好的人",
	Everything: "所有的事", Group: "群：", Project: "项目：", WaitThere: "等我回来", GraveToo: "高风险的事也由对方定", GraveSub: "高风险的事：撤不回的、发生产、删数据、花钱、给权限或密钥。勾了，对方答应或主动说可以，会话就会做，不等你", Somebody: "选谁", One: "再加一条", Drop: "去掉这一条",
	Mark: "消息带「休假中 · AI 代答」", MarkSub: "写在替你发的消息前面", Next: "看一遍再确认",
	AddTitle: "同事休假", Person: "谁", Save: "记下", Changed: named("记下了，这几天会话不找%s"),
	Menu: "休假…", On: named("休假：%s"), Day: func(t time.Time) string { return t.Format("1月2日") },
}

var leaveEn = Leave{
	Opening: named("A message sent now begins with %s"), Bare: "A message sent now has no mark in front", MarkFrom: named("Marked only from %s on"), But: oneOrMany("1 person or chat is set to have none", "%d people or chats are set to have none"), StartNow: "Start now", Started: "Your leave begins today",
	Title: "Leave", Mine: "My leave", Others: "Colleagues on leave",
	None: "No leave is set", NoneSub: "Say here which days you are off and who decides for you meanwhile",
	Set: "Set a leave…", Edit: "Change…", Soon: "not begun yet", Marked: "Messages sent for you say that you are on leave", Unmarked: "Messages sent for you do not mention the leave",
	NotCover: "No chat is covered: nothing is answered for you while you are away", CoveredAll: "On-call is on and answers as usual while you are away", Choose: "Choose chats to cover", Covered: oneOrMany("1 chat is covered now and is answered as usual", "%d chats are covered now and are answered as usual"),
	NoOthers: "No colleague is on leave", Add: "Add somebody…", Days: "Change days…", IsBack: "Is back",
	Until: func(d, b string) string { return d + ", back on " + b }, Kept: oneOrMany("1 thing waits for them", "%d things wait for them"),
	SetTitle: "Set a leave", When: "Which days", Quick: [4]string{"Today", "Tomorrow", "Next week", "A week from tomorrow"}, Length: oneOrMany("one day", "%d days"),
	PickDays: "Click the first day, then the last one. For a single day click it twice", Over: "These days are over", TooFar: "At most 120 days ahead",
	Who: "Who decides meanwhile", Usual: "As usual", Name: "Name people", Wait: "Wait for me",
	Cancel: "Cancel leave", Cancelled: fixed("Your leave is cancelled"), UsualSub: "They decide as usual; the rest waits for you", NobodyYet: "Nobody is set: everything waits for you", NameSub: "Whatever is not listed goes as usual", WaitSub: "Everything waits, also where somebody decides for you otherwise",
	AloneSub:   "Whoever you set in each chat app decides",
	Everything: "Everything", Group: "Group: ", Project: "Project: ", WaitThere: "Wait for me", GraveToo: "High-risk matters too", GraveSub: "High-risk: what cannot be undone, production, deleting data, spending, access and secrets. When ticked, a yes from them is enough, also one they give unasked, and nothing waits for you", Somebody: "Who", One: "Add another", Drop: "Remove this one",
	Mark: "Messages say “on leave · AI reply”", MarkSub: "In front of what is sent for you", Next: "Read it through",
	AddTitle: "A colleague's leave", Person: "Who", Save: "Note it", Changed: named("Noted. Sessions leave %s alone on these days"),
	Menu: "Leave…", On: named("On leave: %s"), Day: func(t time.Time) string { return t.Format("Jan 2") },
}

var leaveJa = Leave{
	Opening: named("いま送るメッセージの先頭：%s"), Bare: "いま送るメッセージに印は付きません", MarkFrom: named("印が付くのは%sから"), But: oneOrMany("個別に「印なし」が 1 件", "個別に「印なし」が %d 件"), StartNow: "今すぐ始める", Started: "休暇は今日からです",
	Title: "休暇", Mine: "自分の休暇", Others: "同僚の休暇",
	None: "休暇は設定されていません", NoneSub: "休む日と、その間に代わりに決める人をここで設定します",
	Set: "休暇を設定…", Edit: "変更…", Soon: "まだ始まっていません", Marked: "代わりに送るメッセージに休暇中と付けます", Unmarked: "代わりに送るメッセージに休暇とは書きません",
	NotCover: "対応中のチャットがないため、休暇中に自動で返信しません", CoveredAll: "当番はオンです。休暇中も返信します", Choose: "対応するチャットを選ぶ", Covered: oneOrMany("今は 1 件のチャットに対応中で、休暇中も返信します", "今は %d 件のチャットに対応中で、休暇中も返信します"),
	NoOthers: "休暇中の同僚はいません", Add: "追加…", Days: "日付を変更…", IsBack: "戻った",
	Until: func(d, b string) string { return d + "、" + b + "に復帰" }, Kept: oneOrMany("復帰を待つ用件が 1 件", "復帰を待つ用件が %d 件"),
	SetTitle: "休暇を設定", When: "いつ", Quick: [4]string{"今日", "明日", "来週", "明日から1週間"}, Length: oneOrMany("1 日", "%d 日間"),
	PickDays: "最初の日、最後の日の順にクリック。1 日だけなら 2 回クリック", Over: "この期間は過ぎています", TooFar: "120 日先までです",
	Who: "その間に決める人", Usual: "普段どおり", Name: "人を指定", Wait: "復帰を待つ",
	Cancel: "休暇を取り消す", Cancelled: fixed("休暇を取り消しました"), UsualSub: "普段どおりこの人たちが決め、ほかはあなたを待ちます", NobodyYet: "まだ誰も設定していません。すべてあなたを待ちます", NameSub: "書いていないものは普段どおりです", WaitSub: "普段は任せているものも、すべてあなたを待ちます",
	AloneSub:   "各チャットで設定した人が決めます",
	Everything: "すべて", Group: "グループ：", Project: "プロジェクト：", WaitThere: "復帰を待つ", GraveToo: "高リスクのことも任せる", GraveSub: "高リスクのこと：元に戻せないこと、本番、データ削除、支払い、権限や秘密情報。チェックすると、相手の承認（自分から言った場合も含む）だけで進め、あなたを待ちません", Somebody: "誰", One: "もう 1 件追加", Drop: "これを外す",
	Mark: "「休暇中・AI 代理返信」と付ける", MarkSub: "代わりに送るメッセージの先頭に付けます", Next: "内容を確認",
	AddTitle: "同僚の休暇", Person: "誰", Save: "記録", Changed: named("記録しました。この間、セッションは%sさんに連絡しません"),
	Menu: "休暇…", On: named("休暇：%s"), Day: func(t time.Time) string { return t.Format("1月2日") },
}

var leaveEs = Leave{
	Opening: named("Un mensaje enviado ahora empieza por %s"), Bare: "Un mensaje enviado ahora no lleva marca", MarkFrom: named("Con marca solo desde el %s"), But: oneOrMany("1 persona o chat va siempre sin ella", "%d personas o chats van siempre sin ella"), StartNow: "Empezar ya", Started: "Tus vacaciones empiezan hoy",
	Title: "Vacaciones", Mine: "Mis vacaciones", Others: "Vacaciones de colegas",
	None: "No hay vacaciones puestas", NoneSub: "Di aquí qué días no estás y quién decide por ti mientras tanto",
	Set: "Poner vacaciones…", Edit: "Cambiar…", Soon: "aún no han empezado", Marked: "Los mensajes enviados por ti dicen que estás de vacaciones", Unmarked: "Los mensajes enviados por ti no mencionan las vacaciones",
	NotCover: "No se cubre ningún chat: nadie responderá por ti en vacaciones", CoveredAll: "La guardia está activa y responde como siempre", Choose: "Elegir chats que cubrir", Covered: oneOrMany("Ahora se cubre 1 chat y se responde como siempre", "Ahora se cubren %d chats y se responde como siempre"),
	NoOthers: "Ningún colega está de vacaciones", Add: "Añadir…", Days: "Cambiar días…", IsBack: "Ya volvió",
	Until: func(d, b string) string { return d + ", vuelve el " + b }, Kept: oneOrMany("1 asunto espera a que vuelva", "%d asuntos esperan a que vuelva"),
	SetTitle: "Poner vacaciones", When: "Qué días", Quick: [4]string{"Hoy", "Mañana", "Semana próxima", "Desde mañana, 1 sem."}, Length: oneOrMany("un día", "%d días"),
	PickDays: "Haz clic en el primer día y luego en el último. Para uno solo, dos clics", Over: "Esos días ya pasaron", TooFar: "Como mucho, a 120 días vista",
	Who: "Quién decide mientras tanto", Usual: "Lo normal", Name: "Elegir", Wait: "Me espera",
	Cancel: "Cancelar vacaciones", Cancelled: fixed("Vacaciones canceladas"), UsualSub: "Deciden ellos, como siempre; lo demás te espera", NobodyYet: "No hay nadie puesto: todo te espera", NameSub: "Lo que no esté en la lista va como siempre", WaitSub: "Todo te espera, también lo que otros deciden normalmente",
	AloneSub:   "Decide quien hayas puesto en cada chat",
	Everything: "Todo", Group: "Grupo: ", Project: "Proyecto: ", WaitThere: "Me espera", GraveToo: "También lo de alto riesgo", GraveSub: "Alto riesgo: lo que no se puede deshacer, producción, borrar datos, gastos, accesos y secretos. Si lo marcas, basta con su sí, también si lo da sin que se le pregunte, y nada te espera", Somebody: "Quién", One: "Añadir otra", Drop: "Quitar esta",
	Mark: "Con «ausente · responde la IA»", MarkSub: "Delante de lo que se envía por ti", Next: "Revisar",
	AddTitle: "Vacaciones de un colega", Person: "Quién", Save: "Anotar", Changed: named("Anotado. Esos días las sesiones no escriben a %s"),
	Menu: "Vacaciones…", On: named("Vacaciones: %s"), Day: func(t time.Time) string {
		return t.Format("2 ") + []string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"}[t.Month()-1]
	},
}
