package words

import "fmt"

// Folks is what only the page of people on a phone says.
type Folks struct {
	SplitFrom                             func(string) string
	Edit, Merge, Split, Save              string
	Scope                                 func(shown, loaded, total int) string
	NoMatch, AnyFrequency, Previous, Next string
	// Title is over the page, and on the way to it.
	Title                          string
	More                           func(int) string
	None, NoneSub, NotFound, OnMac string
}

var folksZh = Folks{
	SplitFrom: func(name string) string { return fmt.Sprintf("保留 %s，选择要拆出的账号", name) },
	Edit:      "编辑资料", Merge: "合并人脉", Split: "拆分账号", Save: "保存",
	Scope:   func(n, l, t int) string { return fmt.Sprintf("当前视图 %d 人 · 已加载 %d/%d 人", n, l, t) },
	NoMatch: "已加载的人中没有符合当前条件的", AnyFrequency: "不限频率", Previous: "上一组", Next: "下一组",
	Title: "人脉",
	More:  func(n int) string { return fmt.Sprintf("再看一些，还有 %d 人", n) }, None: "还没有认识的人", NoneSub: "在 Mac 的「人脉」里打开梳理，聊过的人就会出现在这里", NotFound: "没有找到",
	OnMac: "公司、录音和聊天原话留在 Mac 上。",
}

var folksEn = Folks{
	SplitFrom: func(name string) string { return fmt.Sprintf("Keep %s and choose the account to separate", name) },
	Edit:      "Edit profile", Merge: "Merge contacts", Split: "Split accounts", Save: "Save",
	Scope:   func(n, l, t int) string { return fmt.Sprintf("In this view: %d · Loaded: %d/%d", n, l, t) },
	NoMatch: "No one loaded matches this view.", AnyFrequency: "Any frequency", Previous: "Previous group", Next: "Next group",
	Title: "People you know",
	More:  oneOrMany("Show more, 1 person left", "Show more, %d people left"), None: "Nobody here yet", NoneSub: "Turn on reading under People on the Mac, and those you talk with appear here", NotFound: "Nobody found",
	OnMac: "Company details, recordings and original messages stay on the Mac.",
}

var folksJa = Folks{
	SplitFrom: func(name string) string {
		return fmt.Sprintf("%s を残し、分離するアカウントを選択", name)
	},
	Edit: "プロフィールを編集", Merge: "連絡先を統合", Split: "アカウントを分離", Save: "保存する",
	Scope: func(n, l, t int) string {
		return fmt.Sprintf("表示対象 %d 人 · 読み込み済み %d/%d 人", n, l, t)
	},
	NoMatch: "読み込み済みの人に該当者はいません", AnyFrequency: "頻度を問わない", Previous: "前のグループ", Next: "次のグループ",
	Title: "人脈",
	More:  func(n int) string { return fmt.Sprintf("もっと見る（残り%d人）", n) }, None: "まだ誰もいません", NoneSub: "Mac の「人脈」で読み取りをオンにすると、やり取りした人がここに出ます", NotFound: "見つかりません",
	OnMac: "会社情報、録音、チャットの原文は Mac に残ります。",
}

var folksEs = Folks{
	SplitFrom: func(name string) string {
		return fmt.Sprintf("Conserva %s y elige la cuenta que quieres separar", name)
	},
	Edit: "Editar perfil", Merge: "Fusionar contactos", Split: "Separar cuentas", Save: "Guardar",
	Scope:   func(n, l, t int) string { return fmt.Sprintf("En esta vista: %d · Cargados: %d/%d", n, l, t) },
	NoMatch: "Nadie de los contactos cargados coincide con esta vista.", AnyFrequency: "Cualquier frecuencia", Previous: "Grupo anterior", Next: "Grupo siguiente",
	Title: "Conocidos",
	More:  oneOrMany("Ver más, queda 1 persona", "Ver más, quedan %d personas"), None: "Aún no hay nadie", NoneSub: "Activa la lectura en Personas en el Mac y aquí aparecerá la gente con quien hablas", NotFound: "No se encontró a nadie",
	OnMac: "La empresa, las grabaciones y los mensajes originales se quedan en el Mac.",
}
