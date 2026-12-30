package words

// WeChatNews tells those who connected WeChat before the app said so what it
// means for their account.
type WeChatNews struct{ Title, Text, Look, OK string }

var weChatZh = WeChatNews{
	Title: "微信把自动回复和多开列为外挂", Look: "看报道", OK: "知道了",
	Text: "据媒体报道，微信 12 月 3 日公告，会按违规程度处置账号。式神替你回微信、另开的专用微信都算。重要的号建议别再用。只写草稿、自己发，风险会小一些，但还在。",
}

var weChatEn = WeChatNews{
	Title: "WeChat now counts automatic replies as a banned tool", Look: "Read the report (Chinese)", OK: "Got it",
	Text: "According to press reports, WeChat announced on December 3 that automatic replies and running several WeChats are banned, and that accounts are penalised. Shikigami's replies and its second WeChat both count. Better stop using an account that matters to you. Drafts that you send yourself lower the risk but do not remove it.",
}

var weChatJa = WeChatNews{
	Title: "WeChat が自動返信と複数起動を不正ツールに挙げました", Look: "報道を見る（中国語）", OK: "わかりました",
	Text: "報道によると、WeChat は 12 月 3 日の公告で、違反の程度に応じてアカウントを処分するとしています。式神の返信も専用の WeChat も当てはまります。大切なアカウントでは使い続けないことをおすすめします。下書きを自分で送れば危険は減りますが、なくなりません。",
}

var weChatEs = WeChatNews{
	Title: "WeChat considera herramientas prohibidas las respuestas automáticas", Look: "Leer la noticia (en chino)", OK: "Entendido",
	Text: "Según la prensa, WeChat anunció el 3 de diciembre que prohíbe las respuestas automáticas y tener varios WeChat abiertos, y que sanciona las cuentas. Las respuestas de Shikigami y su segundo WeChat cuentan. Mejor deja de usar una cuenta que te importe. Enviar tú los borradores reduce el riesgo, pero no lo elimina.",
}
