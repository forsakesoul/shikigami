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
}

func size(format string) func(int) string {
	return func(mb int) string { return fmt.Sprintf(format, mb) }
}

func percent(n int) string { return fmt.Sprintf("%d%%", n) }

var extrasZh = Extras{
	Title: "推荐一起装", Sub: "这些能让式神更好用，都从各自官方的地方下载，核对后才装。不想要的去掉勾，跳过也能用，以后在「工具」里还能装。",
	Get: "装上勾选的", Again: "再试一次", Terms: "看条款",
	Waits: "等着装", Works: "正在装", Here: "装好了", Goes: "正在装，可以先往下走。",
	More: "推荐的还没装全", See: "看看",
	SignIn: func(ai string) string { return "登录 " + ai }, Size: size("约 %d MB"), Percent: percent,
	Faults: map[string]string{"download": "没下载成功，看看网络", "check": "和官方的签名或校验值对不上，没有装", "failed": "没装上"},
}

var extrasEn = Extras{
	Title: "Recommended with it", Sub: "These make Shikigami more useful. Each comes from its own makers and is checked before it is installed. Untick what you do not want. You can skip this and install them later under Tools.",
	Get: "Install these", Again: "Try again", Terms: "See the terms",
	Waits: "Waiting", Works: "Installing", Here: "Installed", Goes: "Installing. You can go on meanwhile.",
	More: "Some recommended programs are missing", See: "Show",
	SignIn: func(ai string) string { return "Sign in to " + ai }, Size: size("about %d MB"), Percent: percent,
	Faults: map[string]string{"download": "The download failed. Check the network", "check": "It does not match the official signature or checksum, so it was not installed", "failed": "It was not installed"},
}

var extrasJa = Extras{
	Title: "一緒に入れるのがおすすめ", Sub: "式神がもっと便利になります。それぞれ公式の配布元からダウンロードし、確認してから入れます。不要なものはチェックを外してください。スキップしても使え、あとで「ツール」から入れられます。",
	Get: "選んだものを入れる", Again: "もう一度", Terms: "規約を見る",
	Waits: "待機中", Works: "入れています", Here: "入りました", Goes: "入れています。先に進んでもかまいません。",
	More: "おすすめのうち、まだ入っていないものがあります", See: "見る",
	SignIn: func(ai string) string { return ai + " にログイン" }, Size: size("約 %d MB"), Percent: percent,
	Faults: map[string]string{"download": "ダウンロードできませんでした。ネットワークを確認してください", "check": "公式の署名またはチェックサムと一致しないため、入れていません", "failed": "入れられませんでした"},
}

var extrasEs = Extras{
	Title: "Recomendado con Shikigami", Sub: "Con esto Shikigami es más útil. Cada programa viene de su propio autor y se comprueba antes de instalarlo. Desmarca lo que no quieras. Puedes saltarte este paso e instalarlo luego en Herramientas.",
	Get: "Instalar lo marcado", Again: "Probar otra vez", Terms: "Ver condiciones",
	Waits: "En espera", Works: "Instalando", Here: "Instalado", Goes: "Instalando. Puedes seguir mientras tanto.",
	More: "Faltan programas recomendados", See: "Ver",
	SignIn: func(ai string) string { return "Entrar en " + ai }, Size: size("unos %d MB"), Percent: percent,
	Faults: map[string]string{"download": "No se pudo descargar. Revisa la red", "check": "No coincide con la firma o la suma oficial, así que no se instaló", "failed": "No se instaló"},
}
