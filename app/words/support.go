package words

// Support is the row for those who would like to give something back, and its
// window.
type Support struct {
	Title, Sub, Open string
	// Say is that it is free, and the same for everybody.
	Say           string
	WeChat, Ali   string
	Card, CardSub string
	// Codes and Cards lead to the other way.
	Codes, Cards string
	Failed       string
}

var supportZh = Support{
	Title: "支持式神", Sub: "式神免费开源，支持是自愿的", Open: "看看",
	Say:    "式神免费、开源，给不给，功能都一样。要是它帮你省了时间，想请作者喝杯咖啡，可以在这里。",
	WeChat: "微信支付", Ali: "支付宝",
	Card: "打开 GitHub Sponsors", CardSub: "用银行卡，哪个国家的都行。在浏览器里打开。",
	Codes: "用微信或支付宝", Cards: "用银行卡", Failed: "收款码显示不出来，可以用银行卡",
}

var supportEn = Support{
	Title: "Support Shikigami", Sub: "Shikigami is free and open source. Giving is up to you", Open: "Look",
	Say:    "Shikigami is free and open source, and every feature is there whether you give or not. If it saves you time and you would like to give something back, you can do it here.",
	WeChat: "WeChat Pay", Ali: "Alipay",
	Card: "Open GitHub Sponsors", CardSub: "With a card from any country. It opens in your browser.",
	Codes: "Use WeChat Pay or Alipay", Cards: "Use a card", Failed: "The codes cannot be shown. A card works too",
}

var supportJa = Support{
	Title: "式神を支援する", Sub: "式神は無料のオープンソースです。支援は任意です", Open: "見る",
	Say:    "式神は無料のオープンソースで、支援の有無で機能は変わりません。時間の節約になり、お礼をしたいと思ったら、ここからどうぞ。",
	WeChat: "WeChat Pay", Ali: "Alipay",
	Card: "GitHub Sponsors を開く", CardSub: "どの国のカードでも使えます。ブラウザーで開きます。",
	Codes: "WeChat Pay か Alipay を使う", Cards: "カードを使う", Failed: "コードを表示できません。カードも使えます",
}

var supportEs = Support{
	Title: "Apoyar a Shikigami", Sub: "Shikigami es gratis y de código abierto. Apoyarlo es voluntario", Open: "Ver",
	Say:    "Shikigami es gratis y de código abierto, y todas las funciones están ahí, des algo o no. Si te ahorra tiempo y quieres devolver algo, puedes hacerlo aquí.",
	WeChat: "WeChat Pay", Ali: "Alipay",
	Card: "Abrir GitHub Sponsors", CardSub: "Con tarjeta de cualquier país. Se abre en el navegador.",
	Codes: "Usar WeChat Pay o Alipay", Cards: "Usar una tarjeta", Failed: "No se pueden mostrar los códigos. También vale la tarjeta",
}
