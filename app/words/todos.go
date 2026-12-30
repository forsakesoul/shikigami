package words

import (
	"fmt"
	"strings"
)

// Todos is what the page of the things to do says.
type Todos struct {
	Title, Switch, SwitchSub string
	// Levels are to note them, to list them only, and off.
	Levels        [3]string
	Starts, Stuck string
	Looked        func(ago string) string
	// Phone is the way to Apple Reminders, and Reminders how it stands.
	Phone, Get, Allow                 string
	InList                            func(list string) string
	Reminders                         map[string]string
	Yours, Pick, Done                 string
	None, NoneSub                     string
	Finish, Undone, Keep, Drop, Seems string
	// Elsewhere tells them from what the sessions want decided.
	Elsewhere func(page, part string) string
	// Held is why one is only listed. That of "careful" names the Wants.
	Held, Wants map[string]string
	Joined      string
	Ended       map[string]string
}

// Why says why it is only listed, or nothing.
func (x Todos) Why(held string, wants []string) string {
	if held != "careful" {
		return x.Held[held]
	}
	var all []string
	for _, w := range wants {
		if s := x.Wants[w]; s != "" {
			all = append(all, s)
		}
	}
	return fmt.Sprintf(x.Held[held], strings.Join(all, x.Joined))
}

// EndedBy says how it came to be done; why are the words of the other side.
func (x Todos) EndedBy(by, why string) string {
	if why == "" {
		return x.Ended[by]
	}
	return x.Ended[by] + " · “" + why + "”"
}

var todosZh = Todos{
	Title: "待办", Switch: "从邮件里找出要你办的事", SwitchSub: "每半小时看一次新邮件，要你回、要你办的记到这里。你回了信，要回的那条会自己勾掉",
	Levels: [3]string{"自动记", "先列给我看", "关"}, Starts: "马上开始看第一遍", Looked: named("每半小时看一次，%s看过"), Stuck: "最近几次没看成，过一会儿再试",
	Phone: "同步到「提醒事项」", Get: "去装", Allow: "允许", InList: named("在「%s」列表里。用 iCloud 的话，手机上也有，在哪边勾掉都算"),
	Reminders: map[string]string{"ok": "", "none": "装上 reminders-use，手机上也能看、能勾。不装就只记在这里", "access": "还差一步，让 macOS 允许 reminders-use 使用提醒事项", "denied": "没有权限。到系统设置的「隐私与安全性 → 提醒事项」里，把 reminders-use 打开", "list": "提醒事项里的列表没了，或者有个同名的列表是你自己的。先只记在这里", "failed": "刚才没同步成，过一会儿再试"},
	Yours:     "要你办的", Pick: "没有自动记，你来挑", Done: "办完的", None: "没有要办的事", NoneSub: "有新邮件要你办事，会列在这里",
	Elsewhere: func(page, part string) string {
		return fmt.Sprintf("这里是别人要你去办的事。会话等你点头的，在「%s」的「%s」里。", page, part)
	},
	Finish: "办完了", Undone: "还没办完", Keep: "记下", Drop: "不用办", Seems: "看起来办完了",
	Held:  map[string]string{"listed": "", "withheld": "信里有密码或验证码，正文没给 AI 看", "careful": "小心，你没联系过这个人，对方要你%s", "stranger": "你没联系过这个人", "unsure": "拿不准是不是要你办", "full": "今天自动记满了", "wait": ""},
	Wants: map[string]string{"money": "付款", "link": "点链接", "data": "给资料"}, Joined: "、",
	Ended: map[string]string{"reply": "你回过信了", "said": "对方说办完了", "user": "你勾掉的"},
}

var todosEn = Todos{
	Title: "To-dos", Switch: "Find what you have to do in your mail", SwitchSub: "Looks at new mail every half hour and notes what you have to answer or do. Once you answer, what only waited for that is ticked off",
	Levels: [3]string{"Note them", "Only list them", "Off"}, Starts: "The first look starts in a moment", Looked: named("Looks every half hour, last %s"), Stuck: "The last looks did not work; it tries again in a while",
	Phone: "In Apple Reminders too", Get: "Get it", Allow: "Allow", InList: named("In the list “%s”. With iCloud they are on your phone as well; tick them off in either place"),
	Reminders: map[string]string{"ok": "", "none": "With reminders-use you see them and tick them off on your phone. Without it they are only here", "access": "One step left: macOS has to let reminders-use into Reminders", "denied": "No access. In System Settings, Privacy & Security, Reminders, turn on reminders-use", "list": "The list in Reminders is gone, or one of your own has its name. They are only here for now", "failed": "That did not work; it tries again in a while"},
	Yours:     "For you to do", Pick: "Not noted, yours to pick", Done: "Done", None: "Nothing to do", NoneSub: "When a new mail wants something from you, it is listed here",
	Elsewhere: func(page, part string) string {
		return fmt.Sprintf("These are things others want you to do. What your sessions want you to decide is on “%s”, under “%s”.", page, part)
	},
	Finish: "Done", Undone: "Not done yet", Keep: "Note it", Drop: "Not needed", Seems: "Looks done",
	Held:  map[string]string{"listed": "", "withheld": "It holds a password or code, so the AI did not see the text", "careful": "Careful: you never wrote to them, and they want you to %s", "stranger": "You never wrote to them", "unsure": "Not sure that you have to do it", "full": "Enough was noted today", "wait": ""},
	Wants: map[string]string{"money": "pay", "link": "open a link", "data": "hand over data"}, Joined: ", ",
	Ended: map[string]string{"reply": "You answered", "said": "They say it is done", "user": "You ticked it off"},
}

var todosJa = Todos{
	Title: "やること", Switch: "メールからやることを見つける", SwitchSub: "30 分ごとに新着メールを確認し、返信や対応が必要なものをここに記録します。返信だけで済むものは、返信すると完了になります",
	Levels: [3]string{"自動で記録", "一覧だけ", "オフ"}, Starts: "まもなく最初の確認を始めます", Looked: named("30 分ごとに確認。前回は%s"), Stuck: "ここ数回は確認できませんでした。しばらくして再試行します",
	Phone: "「リマインダー」にも入れる", Get: "入れる", Allow: "許可する", InList: named("リスト「%s」にあります。iCloud を使っていればスマホにも表示され、どちらで完了にしても反映されます"),
	Reminders: map[string]string{"ok": "", "none": "reminders-use を入れると、スマホでも確認して完了にできます。入れなければ、ここにだけ記録します", "access": "あと一つ、reminders-use がリマインダーを使えるように macOS で許可してください", "denied": "許可がありません。システム設定の「プライバシーとセキュリティ」の「リマインダー」で reminders-use をオンにしてください", "list": "リマインダーのリストがなくなったか、同じ名前のリストがすでにあります。いまはここにだけ記録しています", "failed": "同期できませんでした。しばらくして再試行します"},
	Yours:     "対応が必要なもの", Pick: "自動では記録しなかったもの", Done: "完了", None: "やることはありません", NoneSub: "対応が必要なメールが届くと、ここに表示します",
	Elsewhere: func(page, part string) string {
		return fmt.Sprintf("ここにあるのは、ほかの人から頼まれたことです。セッションが判断を待っているものは「%s」の「%s」にあります。", page, part)
	},
	Finish: "完了", Undone: "まだ終わっていない", Keep: "記録する", Drop: "対応しない", Seems: "完了したようです",
	Held:  map[string]string{"listed": "", "withheld": "パスワードやコードを含むため、本文は AI に渡していません", "careful": "ご注意ください。連絡したことのない相手からの依頼です（%s）", "stranger": "連絡したことのない相手です", "unsure": "対応が必要かどうかはっきりしません", "full": "今日の自動記録の上限に達しました", "wait": ""},
	Wants: map[string]string{"money": "支払い", "link": "リンクを開く", "data": "情報の提供"}, Joined: "、",
	Ended: map[string]string{"reply": "返信済み", "said": "相手が完了と伝えています", "user": "ご自身で完了にしました"},
}

var todosEs = Todos{
	Title: "Pendientes", Switch: "Buscar en el correo lo que tienes que hacer", SwitchSub: "Mira el correo nuevo cada media hora y anota lo que tienes que responder o hacer. Cuando respondes, lo que solo esperaba eso queda hecho",
	Levels: [3]string{"Anotarlos", "Solo listarlos", "No"}, Starts: "La primera revisión empieza enseguida", Looked: named("Mira cada media hora, la última vez %s"), Stuck: "Las últimas veces no funcionó; lo intentará de nuevo en un rato",
	Phone: "También en Recordatorios", Get: "Instalar", Allow: "Permitir", InList: named("En la lista «%s». Con iCloud también están en tu móvil; márcalos donde quieras"),
	Reminders: map[string]string{"ok": "", "none": "Con reminders-use los ves y los marcas en el móvil. Sin él, solo están aquí", "access": "Falta un paso: macOS debe permitir que reminders-use use Recordatorios", "denied": "No hay permiso. En Ajustes del Sistema, Privacidad y seguridad, Recordatorios, activa reminders-use", "list": "La lista de Recordatorios ya no está, o una tuya tiene el mismo nombre. Por ahora solo están aquí", "failed": "No funcionó; lo intentará de nuevo en un rato"},
	Yours:     "Te toca hacerlo", Pick: "Sin anotar, tú eliges", Done: "Hecho", None: "Nada pendiente", NoneSub: "Cuando un correo nuevo te pida algo, saldrá aquí",
	Elsewhere: func(page, part string) string {
		return fmt.Sprintf("Esto es lo que otros te piden hacer. Lo que tus sesiones quieren que decidas está en «%s», en «%s».", page, part)
	},
	Finish: "Hecho", Undone: "Aún no", Keep: "Anotarlo", Drop: "No hace falta", Seems: "Parece hecho",
	Held:  map[string]string{"listed": "", "withheld": "Contiene una contraseña o un código, así que la IA no vio el texto", "careful": "Cuidado: nunca le has escrito, y quiere que hagas esto: %s", "stranger": "Nunca le has escrito", "unsure": "No está claro que te toque a ti", "full": "Hoy ya se anotaron bastantes", "wait": ""},
	Wants: map[string]string{"money": "pagar", "link": "abrir un enlace", "data": "dar datos"}, Joined: ", ",
	Ended: map[string]string{"reply": "Respondiste", "said": "Dicen que ya está", "user": "Lo marcaste tú"},
}
