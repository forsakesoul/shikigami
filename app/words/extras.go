package words

import "fmt"

// Extras is what the app says of the programs it recommends. What each is for
// is said by the service.
type Extras struct {
	Title, Sub, Get, Again, Terms string
	Waits, Works, Here            string
	Goes                          string
	// More names what is left to install, on the page of tools.
	More, See string
	SignIn    func(ai string) string
	Size      func(mb int) string
	Percent   func(n int) string
	Faults    map[string]string
	// Of Rex: Best is the mark in the list, Rex and Now the titles of the card
	// before and after, Needs the one over an action that waits for it.
	Best, Rex, RexNow, GetRex, No, OpenRex, Known string
	Needs, NeedsSub, Cannot                       string
}

func size(format string) func(int) string {
	return func(mb int) string { return fmt.Sprintf(format, mb) }
}

var extrasZh = Extras{
	Title: "推荐一起装", Sub: "这些能让式神更好用，都从各自官方的地方下载，核对后才装。不想要的去掉勾，跳过也能用，以后在「工具」里还能装。",
	Get: "装上勾选的", Again: "再试一次", Terms: "看条款",
	Waits: "等着装", Works: "正在装", Here: "装好了", Goes: "正在装，可以先往下走。",
	More: "推荐的还没装全", See: "看看",
	Best: "强烈推荐", Rex: "推荐装 Rex", RexNow: "Rex 装好了", GetRex: "装上 Rex", No: "不用了", OpenRex: "打开 Rex", Known: "知道了",
	Needs: "这一步要用 Rex", NeedsSub: "装好以后会接着做刚才那件事。", Cannot: "这一步要用 Rex，它只能装在 Apple 芯片、macOS 15 以上的 Mac 上",
	SignIn: func(ai string) string { return "登录 " + ai }, Size: size("约 %d MB"), Percent: percent,
	Faults: map[string]string{"download": "没下载成功，看看网络", "check": "和官方的签名或校验值对不上，没有装", "failed": "没装上"},
}

var extrasEn = Extras{
	Title: "Recommended with it", Sub: "These make Shikigami more useful. Each comes from its own makers and is checked before it is installed. Untick what you do not want. You can skip this and install them later under Tools.",
	Get: "Install these", Again: "Try again", Terms: "See the terms",
	Waits: "Waiting", Works: "Installing", Here: "Installed", Goes: "Installing. You can go on meanwhile.",
	More: "Some recommended programs are missing", See: "Show",
	Best: "Strongly recommended", Rex: "Get Rex", RexNow: "Rex is installed", GetRex: "Install Rex", No: "No, thanks", OpenRex: "Open Rex", Known: "Got it",
	Needs: "This needs Rex", NeedsSub: "Once it is installed, what you just asked for goes on.", Cannot: "This needs Rex, which runs only on a Mac with Apple silicon and macOS 15 or later",
	SignIn: func(ai string) string { return "Sign in to " + ai }, Size: size("about %d MB"), Percent: percent,
	Faults: map[string]string{"download": "The download failed. Check the network", "check": "It does not match the official signature or checksum, so it was not installed", "failed": "It was not installed"},
}

var extrasJa = Extras{
	Title: "一緒に入れるのがおすすめ", Sub: "式神がもっと便利になります。それぞれ公式の配布元からダウンロードし、確認してから入れます。不要なものはチェックを外してください。スキップしても使え、あとで「ツール」から入れられます。",
	Get: "選んだものを入れる", Again: "もう一度", Terms: "規約を見る",
	Waits: "待機中", Works: "入れています", Here: "入りました", Goes: "入れています。先に進んでもかまいません。",
	More: "おすすめのうち、まだ入っていないものがあります", See: "見る",
	Best: "強くおすすめ", Rex: "Rex がおすすめです", RexNow: "Rex が入りました", GetRex: "Rex を入れる", No: "いりません", OpenRex: "Rex を開く", Known: "わかりました",
	Needs: "この操作には Rex が必要です", NeedsSub: "入ると、いまの操作の続きを行います。", Cannot: "この操作には Rex が必要です。Apple シリコンと macOS 15 以降の Mac でのみ動きます",
	SignIn: func(ai string) string { return ai + " にログイン" }, Size: size("約 %d MB"), Percent: percent,
	Faults: map[string]string{"download": "ダウンロードできませんでした。ネットワークを確認してください", "check": "公式の署名またはチェックサムと一致しないため、入れていません", "failed": "入れられませんでした"},
}

var extrasEs = Extras{
	Title: "Recomendado con Shikigami", Sub: "Con esto Shikigami es más útil. Cada programa viene de su propio autor y se comprueba antes de instalarlo. Desmarca lo que no quieras. Puedes saltarte este paso e instalarlo luego en Herramientas.",
	Get: "Instalar lo marcado", Again: "Probar otra vez", Terms: "Ver condiciones",
	Waits: "En espera", Works: "Instalando", Here: "Instalado", Goes: "Instalando. Puedes seguir mientras tanto.",
	More: "Faltan programas recomendados", See: "Ver",
	Best: "Muy recomendado", Rex: "Te recomendamos Rex", RexNow: "Rex está instalado", GetRex: "Instalar Rex", No: "No, gracias", OpenRex: "Abrir Rex", Known: "Entendido",
	Needs: "Para esto hace falta Rex", NeedsSub: "Cuando esté instalado, seguirá lo que acabas de pedir.", Cannot: "Para esto hace falta Rex, que solo funciona en un Mac con chip de Apple y macOS 15 o posterior",
	SignIn: func(ai string) string { return "Entrar en " + ai }, Size: size("unos %d MB"), Percent: percent,
	Faults: map[string]string{"download": "No se pudo descargar. Revisa la red", "check": "No coincide con la firma o la suma oficial, así que no se instaló", "failed": "No se instaló"},
}
