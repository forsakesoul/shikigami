package words

import "fmt"

// Folks is what only the page of people on a phone says.
type Folks struct {
	// Title is over the page, and on the way to it.
	Title                          string
	More                           func(int) string
	None, NoneSub, NotFound, OnMac string
}

var folksZh = Folks{
	Title: "人脉",
	More:  func(n int) string { return fmt.Sprintf("再看一些，还有 %d 人", n) }, None: "还没有认识的人", NoneSub: "在 Mac 的「人脉」里打开梳理，聊过的人就会出现在这里", NotFound: "没有找到",
	OnMac: "公司、录音和聊天原话留在 Mac 上。修改资料请用 Mac。",
}

var folksEn = Folks{
	Title: "People you know",
	More:  oneOrMany("Show more, 1 person left", "Show more, %d people left"), None: "Nobody here yet", NoneSub: "Turn on reading under People on the Mac, and those you talk with appear here", NotFound: "Nobody found",
	OnMac: "Company details, recordings and original messages stay on the Mac. Edit the card there.",
}

var folksJa = Folks{
	Title: "人脈",
	More:  func(n int) string { return fmt.Sprintf("もっと見る（残り%d人）", n) }, None: "まだ誰もいません", NoneSub: "Mac の「人脈」で読み取りをオンにすると、やり取りした人がここに出ます", NotFound: "見つかりません",
	OnMac: "会社情報、録音、チャットの原文は Mac に残ります。編集も Mac で行ってください。",
}

var folksEs = Folks{
	Title: "Conocidos",
	More:  oneOrMany("Ver más, queda 1 persona", "Ver más, quedan %d personas"), None: "Aún no hay nadie", NoneSub: "Activa la lectura en Personas en el Mac y aquí aparecerá la gente con quien hablas", NotFound: "No se encontró a nadie",
	OnMac: "La empresa, las grabaciones y los mensajes originales se quedan en el Mac. Edita la ficha allí.",
}
