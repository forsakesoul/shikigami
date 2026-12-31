package words

// Seek is what a field to choose a person says.
type Seek struct {
	Looking, Type string
	// Chatted are those the user talked with, Directory and Contacts where else
	// it looked, by the name of the app.
	Chatted             string
	Directory, Contacts func(app string) string
	// NotFound names who was looked for, and where.
	NotFound func(name, places string) string
	// OnlyChats: that app has nobody else to offer. Failed: it gave no answer.
	// Denied: without the permission, SignedOut: the sign-in ended.
	OnlyChats, Failed, Denied, SignedOut func(app string) string
	NoLark, And                          string
	// Beyond is above those who are not on the page of people yet, Never says
	// why a chat with somebody cannot be covered.
	Beyond, Never string
}

var seekZh = Seek{
	Beyond: "通讯录里的其他人", Never: "还没聊过。先发一条消息，之后就能接管",
	Looking: "正在查…", Type: "输入名字来找", Chatted: "聊过的人", Directory: named("%s通讯录"), Contacts: named("%s联系人"), And: "、",
	NotFound:  func(name, places string) string { return "没找到「" + name + "」。查了：" + places },
	OnlyChats: named("%s只能找聊过的人"), Failed: named("%s没有查成"), Denied: named("%s没有给查通讯录的权限，只能选已经认识的人"), SignedOut: named("%s的登录过期了，重新登录后才能查通讯录"), NoLark: "没连飞书，没查飞书通讯录",
}

var seekEn = Seek{
	Beyond: "Others in the directory", Never: "You have not talked yet. Write to them first, then the chat can be covered",
	Looking: "Looking…", Type: "Type a name", Chatted: "people you talked with", Directory: named("the %s directory"), Contacts: named("your %s contacts"), And: ", ",
	NotFound:  func(name, places string) string { return "Nobody called “" + name + "”. Looked in: " + places },
	OnlyChats: named("In %s only people you talked with can be found"), Failed: named("The search in %s did not work"), Denied: named("%s does not allow a search of its directory. Only people known here can be chosen"), SignedOut: named("The sign-in to %s has ended. Sign in again to search its directory"), NoLark: "Lark is not connected, so its directory was not searched",
}

var seekJa = Seek{
	Beyond: "名簿にいるほかの人", Never: "まだやり取りがありません。先にメッセージを送ると対応できます",
	Looking: "検索中…", Type: "名前を入力", Chatted: "やり取りした人", Directory: named("%s の連絡先名簿"), Contacts: named("%s の連絡先"), And: "、",
	NotFound: func(name, places string) string {
		return "「" + name + "」は見つかりません。検索先：" + places
	},
	OnlyChats: named("%s ではやり取りした人だけ探せます"), Failed: named("%s の検索に失敗しました"), Denied: named("%s の名簿を検索する権限がありません。すでに知っている人だけ選べます"), SignedOut: named("%s のログインが切れています。ログインし直すと名簿を検索できます"), NoLark: "Lark をつないでいないため、名簿は検索していません",
}

var seekEs = Seek{
	Beyond: "Otras personas del directorio", Never: "Aún no habéis hablado. Escribe primero y luego podrás cubrir el chat",
	Looking: "Buscando…", Type: "Escribe un nombre", Chatted: "personas con las que has hablado", Directory: named("el directorio de %s"), Contacts: named("tus contactos de %s"), And: ", ",
	NotFound: func(name, places string) string {
		return "No hay nadie llamado «" + name + "». Se buscó en: " + places
	},
	OnlyChats: named("En %s solo se encuentra a quien ya has escrito"), Failed: named("La búsqueda en %s no funcionó"), Denied: named("%s no permite buscar en su directorio. Solo puedes elegir a personas ya conocidas"), SignedOut: named("La sesión de %s ha caducado. Vuelve a entrar para buscar en su directorio"), NoLark: "Lark no está conectado, así que no se buscó en su directorio",
}
