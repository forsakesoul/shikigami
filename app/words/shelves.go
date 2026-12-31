package words

import "strconv"

// Shelves are the groups that the settings are sorted in, and what each says of
// itself where they are listed.
type Shelves struct {
	// Names are by the ID of the group in the view. They stand in "Settings > ..."
	// in what the app, the commands and the docs say, see TestSettingsAreNamed.
	Names map[string]string
	// Island is the page about it.
	Island string
	// Find stands in the search, None says that nothing was found.
	Find, None string
	// Linked are the names of what is connected, SignIn of what has to be signed
	// in to again, Down of what cannot be read.
	Linked, SignIn, Down func(names string) string
	Unlinked             string
	// Denied and Unasked are permissions of macOS.
	Denied, Unasked func(names string) string
	On              func(what string) string
	Trusts          func(n int) string
	Count           func(n int) string
	Suggested       func(n int) string
	Paired          func(n int) string
	Alone           string
	// Login is for messages read from login on.
	Login, LoginOff string
}

func around(before, after string) func(string) string {
	return func(x string) string { return before + x + after }
}

// oneOrMore is for a language that tells one from several.
func oneOrMore(one, before, after string) func(int) string {
	return func(n int) string {
		if n == 1 {
			return one
		}
		return before + strconv.Itoa(n) + after
	}
}

var shelvesZh = Shelves{
	Names:  map[string]string{"general": "通用", "links": "连接", "ai": "AI 和回复", "trust": "信任和规则", "devices": "设备和备份", "about": "关于和帮助"},
	Island: "灵动岛", Find: "搜设置，比如「安静时间」", None: "没有找到这项设置",
	Linked: around("连着", ""), SignIn: around("要重新登录：", ""), Down: around("现在读不到：", ""), Unlinked: "还没有连",
	Denied: around("macOS 没允许：", ""), Unasked: around("还没问过：", ""),
	On: around("开着：", ""), Trusts: numbered("单独信任 ", " 个"), Count: numbered("", " 个"), Suggested: numbered("", " 条建议等你看"),
	Paired: numbered("连着 ", " 台设备"), Alone: "没有连别的设备",
	Login: "自动收", LoginOff: "都关着",
}

var shelvesEn = Shelves{
	Names:  map[string]string{"general": "General", "links": "Connections", "ai": "AI and replies", "trust": "Trust and rules", "devices": "Devices and backup", "about": "About and help"},
	Island: "Island", Find: "Search settings, such as “quiet hours”", None: "No such setting",
	Linked: around("Connected: ", ""), SignIn: around("Sign in again: ", ""), Down: around("Cannot be read now: ", ""), Unlinked: "Nothing connected yet",
	Denied: around("macOS does not allow: ", ""), Unasked: around("Not asked yet: ", ""),
	On: around("On: ", ""), Trusts: numbered("Trusted one by one: ", ""), Count: numbered("", ""), Suggested: oneOrMore("1 suggestion to look at", "", " suggestions to look at"),
	Paired: oneOrMore("1 device connected", "", " devices connected"), Alone: "No other device connected",
	Login: "Received by itself", LoginOff: "All off",
}

var shelvesJa = Shelves{
	Names:  map[string]string{"general": "一般", "links": "接続", "ai": "AI と返信", "trust": "信頼とルール", "devices": "デバイスとバックアップ", "about": "情報とヘルプ"},
	Island: "アイランド", Find: "設定を検索（例：静かな時間）", None: "その設定は見つかりません",
	Linked: around("接続中：", ""), SignIn: around("再ログインが必要：", ""), Down: around("今は読めません：", ""), Unlinked: "まだ接続していません",
	Denied: around("macOS が許可していません：", ""), Unasked: around("未確認：", ""),
	On: around("オン：", ""), Trusts: numbered("個別に信頼：", " 件"), Count: numbered("", " 件"), Suggested: numbered("確認待ちの提案が ", " 件"),
	Paired: numbered("", " 台と接続中"), Alone: "ほかのデバイスとは未接続",
	Login: "自動で受信", LoginOff: "すべてオフ",
}

var shelvesEs = Shelves{
	Names:  map[string]string{"general": "General", "links": "Conexiones", "ai": "IA y respuestas", "trust": "Confianza y reglas", "devices": "Dispositivos y copias", "about": "Información y ayuda"},
	Island: "Isla", Find: "Buscar ajustes, como «horas de silencio»", None: "No hay ningún ajuste así",
	Linked: around("Conectado: ", ""), SignIn: around("Inicia sesión otra vez: ", ""), Down: around("Ahora no se puede leer: ", ""), Unlinked: "Nada conectado todavía",
	Denied: around("macOS no permite: ", ""), Unasked: around("Sin preguntar: ", ""),
	On: around("Activado: ", ""), Trusts: numbered("De confianza, uno a uno: ", ""), Count: numbered("", ""), Suggested: oneOrMore("1 sugerencia por ver", "", " sugerencias por ver"),
	Paired: oneOrMore("1 dispositivo conectado", "", " dispositivos conectados"), Alone: "Ningún otro dispositivo conectado",
	Login: "Se reciben solos", LoginOff: "Todo desactivado",
}
