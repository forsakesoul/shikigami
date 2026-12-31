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
	OnMac: "印象、手机号、邮箱、生日和公司不传到手机，要改资料也请到 Mac 上",
}

var folksEn = Folks{
	Title: "People you know",
	More:  oneOrMany("Show more, 1 person left", "Show more, %d people left"), None: "Nobody here yet", NoneSub: "Turn on reading under People on the Mac, and those you talk with appear here", NotFound: "Nobody found",
	OnMac: "Impressions, phone numbers, mail addresses, birthdays and companies are not sent to the phone. Changes are made on the Mac too",
}

var folksJa = Folks{
	Title: "人脈",
	More:  func(n int) string { return fmt.Sprintf("もっと見る（残り%d人）", n) }, None: "まだ誰もいません", NoneSub: "Mac の「人脈」で読み取りをオンにすると、やり取りした人がここに出ます", NotFound: "見つかりません",
	OnMac: "印象、電話番号、メールアドレス、誕生日、会社はスマートフォンに送りません。変更も Mac で行ってください",
}

var folksEs = Folks{
	Title: "Conocidos",
	More:  oneOrMany("Ver más, queda 1 persona", "Ver más, quedan %d personas"), None: "Aún no hay nadie", NoneSub: "Activa la lectura en Personas en el Mac y aquí aparecerá la gente con quien hablas", NotFound: "No se encontró a nadie",
	OnMac: "Las impresiones, los teléfonos, los correos, los cumpleaños y las empresas no se envían al móvil. Los cambios también se hacen en el Mac",
}
