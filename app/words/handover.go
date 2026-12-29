package words

// Handover is the page of the note for a leave.
type Handover struct {
	Title, Look, Back, Making, MakingSub, Ready, Failed, Again, Nothing string
	Sub, Stands, May, Links, LinksHint, Name                            string
	Own, OwnSub, Edit, Save, Cancel, Keep                               string
	Rest, RestSub, Unclear, Sent, Unsure, Colon                         string
	Part                                                                func(who string, n int) string
	Send, Give                                                          func(who string) string
	Missed                                                              func(n int) string
}

func parts(one, many string) func(string, int) string {
	n := oneOrMany(one, many)
	return func(who string, c int) string { return who + n(c) }
}

var handoverZh = Handover{
	Colon: "：", Title: "交接单", Look: "去看", Back: "返回", Making: "正在写交接单", MakingSub: "AI 在整理没办完的事，一般一两分钟", Ready: "写好了，你点发送才会发出去", Failed: "没写成", Again: "重新写", Nothing: "没有要交接的事",
	Sub: "AI 按没办完的事写的，可以改。每个人只收到自己那部分，你不发就不会发出去", Stands: "做到哪", May: "可能要 TA 定", Links: "资料", LinksHint: "贴 https 链接，用空格隔开。对方打不打得开，请你看一眼", Name: "什么事",
	Own: "等你本人", OwnSub: "这件要你本人定，对方只会看到「这件等我回来」", Edit: "改", Save: "保存", Cancel: "取消", Keep: "不交接",
	Rest: "没放进去的", RestSub: "不选就等你回来", Unclear: "分不清是哪个项目", Sent: "已发出", Unsure: "没收到飞书的回话，不确定发出去没有。先去聊天里看一眼",
	Part: parts(" · 1 件", " · %d 件"), Send: named("发给%s"), Give: named("给%s"), Missed: oneOrMany("还有 1 条没写进来，在总览和日报里能看到", "还有 %d 条没写进来，在总览和日报里能看到"),
}

var handoverEn = Handover{
	Colon: ": ", Title: "Handover note", Look: "Open", Back: "Back", Making: "Writing the handover note", MakingSub: "AI puts together what is open. It takes a minute or two", Ready: "It is ready, and goes out only when you press send", Failed: "It could not be written", Again: "Write it again", Nothing: "There is nothing to hand over",
	Sub: "AI wrote it from what is open, and you can change it. Each person gets only their part, and nothing goes out unless you send it", Stands: "So far", May: "They may have to decide", Links: "Links", LinksHint: "https links with a space between. Please check that they can open them", Name: "What it is",
	Own: "Only you", OwnSub: "This is yours to decide. They only see that it waits until you are back", Edit: "Edit", Save: "Save", Cancel: "Cancel", Keep: "Leave out",
	Rest: "Not handed over", RestSub: "It waits for you unless you choose somebody", Unclear: "The project is not clear", Sent: "Sent", Unsure: "Lark did not answer, so it may or may not have gone out. Look into the chat first",
	Part: parts(" · 1 matter", " · %d matters"), Send: named("Send to %s"), Give: named("Give to %s"), Missed: oneOrMany("1 more is not in here. See the Overview and the daily report", "%d more are not in here. See the Overview and the daily report"),
}

var handoverJa = Handover{
	Colon: "：", Title: "引き継ぎメモ", Look: "見る", Back: "戻る", Making: "引き継ぎメモを作成中", MakingSub: "AI が未完了の件をまとめています。1〜2 分かかります", Ready: "できました。送信を押すまで送られません", Failed: "作成できませんでした", Again: "作り直す", Nothing: "引き継ぐ件はありません",
	Sub: "未完了の件から AI が書きました。直せます。各自には担当分だけが届き、送信しない限り送られません", Stands: "現状", May: "判断が必要かもしれないこと", Links: "資料", LinksHint: "https のリンクを空白で区切って入力。相手が開けるか確認してください", Name: "用件",
	Own: "本人のみ", OwnSub: "あなたが決める件です。相手には「戻るまで待ちます」とだけ伝わります", Edit: "編集", Save: "保存する", Cancel: "キャンセル", Keep: "引き継がない",
	Rest: "入れていないもの", RestSub: "選ばなければ復帰を待ちます", Unclear: "どのプロジェクトか不明", Sent: "送信済み", Unsure: "Lark の応答がなく、送信できたか不明です。先にチャットを確認してください",
	Part: parts(" さん · 1 件", " さん · %d 件"), Send: named("%s さんに送信"), Give: named("%s さんへ"), Missed: oneOrMany("ほか 1 件は入っていません。概要と日報で確認できます", "ほか %d 件は入っていません。概要と日報で確認できます"),
}

var handoverEs = Handover{
	Colon: ": ", Title: "Nota de traspaso", Look: "Abrir", Back: "Volver", Making: "Escribiendo la nota de traspaso", MakingSub: "La IA reúne lo pendiente. Tarda uno o dos minutos", Ready: "Está lista y solo sale cuando pulses enviar", Failed: "No se pudo escribir", Again: "Escribirla otra vez", Nothing: "No hay nada que traspasar",
	Sub: "La IA la escribió con lo pendiente y puedes cambiarla. Cada persona recibe solo su parte y nada sale si no lo envías", Stands: "Hasta ahora", May: "Quizá tenga que decidir", Links: "Enlaces", LinksHint: "Enlaces https separados por un espacio. Comprueba que los pueda abrir", Name: "Qué es",
	Own: "Solo tú", OwnSub: "Esto lo decides tú. Solo verá que espera a que vuelvas", Edit: "Editar", Save: "Guardar", Cancel: "Cancelar", Keep: "No traspasar",
	Rest: "Sin traspasar", RestSub: "Espera a que vuelvas, salvo que elijas a alguien", Unclear: "No está claro el proyecto", Sent: "Enviada", Unsure: "Lark no respondió y no se sabe si salió. Mira antes en el chat",
	Part: parts(" · 1 asunto", " · %d asuntos"), Send: named("Enviar a %s"), Give: named("Dar a %s"), Missed: oneOrMany("Hay 1 más que no está aquí. Mira el resumen y el informe diario", "Hay %d más que no están aquí. Mira el resumen y el informe diario"),
}
