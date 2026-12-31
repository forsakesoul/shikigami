package words

import "github.com/leeguooooo/shikigami/app/desk"

// Origin says who set a rule for a chat, and what a session loosened. By is a
// session by its name, empty where that is not known; Limit has a number or
// nothing for no limit.
type Origin struct {
	User, Unknown, Back, Keep string
	By                        func(session string) string
	Title, Sub, Mark, IsBack  string
	Kept                      string
	Limit                     func(from, to string) string
	// Theirs heads what a session wrote about a chat, for a person and a group.
	Theirs [2]string
}

// Of says who set it.
func (t Origin) Of(o desk.Origin) string {
	switch o.By {
	case "user":
		return t.User
	case "session":
		return t.By(o.Who)
	}
	return t.Unknown
}

func most(none string, some func(string) string) func(string) string {
	return func(n string) string {
		if n == "" {
			return none
		}
		return some(n)
	}
}

func named2(with, without string) func(string) string {
	return func(name string) string {
		if name == "" {
			return without
		}
		return with + name
	}
}

var originZh = Origin{
	User: "你定的", Unknown: "没记下是谁定的", Back: "撤掉", Keep: "留着",
	By: func(x string) string {
		if x == "" {
			return "会话定的"
		}
		return "会话「" + x + "」定的"
	},
	Title: "会话放宽了规则", Sub: "已经生效。撤掉就回到原来，会话不能再改成这样", Mark: "AI 发的消息：带标记 → 不带标记",
	IsBack: "已撤掉，回到原来的", Kept: "留下了，算你定的",
	Limit: func(from, to string) string {
		n := most("不限", func(x string) string { return x + " 条" })
		return "每小时最多发：" + n(from) + " → " + n(to)
	},
	Theirs: [2]string{"对这个聊天的要求", "对这个群的要求"},
}

var originEn = Origin{
	User: "Set by you", Unknown: "Not noted who set it", Back: "Take back", Keep: "Keep",
	By:    named2("Set by the session ", "Set by a session"),
	Title: "Loosened by a session", Sub: "In effect already. Taken back, it is as before, and no session can set it like this again", Mark: "What an AI sends: marked → not marked",
	IsBack: "Taken back, it is as before", Kept: "Kept as your own",
	Limit: func(from, to string) string {
		n := most("no limit", func(x string) string { return x })
		return "Messages an hour: " + n(from) + " → " + n(to)
	},
	Theirs: [2]string{"What is wanted in this chat", "What is wanted in this group"},
}

var originJa = Origin{
	User: "自分で設定", Unknown: "誰が設定したかの記録なし", Back: "取り消す", Keep: "このまま",
	By: func(x string) string {
		if x == "" {
			return "セッションが設定"
		}
		return "セッション「" + x + "」が設定"
	},
	Title: "セッションがルールをゆるめました", Sub: "すでに有効です。取り消すと元に戻り、セッションは同じ変更をできなくなります", Mark: "AI が送るメッセージ：印あり → 印なし",
	IsBack: "取り消して元に戻しました", Kept: "自分の設定として残しました",
	Limit: func(from, to string) string {
		n := most("無制限", func(x string) string { return x + " 件" })
		return "1 時間の送信数：" + n(from) + " → " + n(to)
	},
	Theirs: [2]string{"このチャットへの要望", "このグループへの要望"},
}

var originEs = Origin{
	User: "Lo pusiste tú", Unknown: "No consta quién lo puso", Back: "Deshacer", Keep: "Dejarlo",
	By:    named2("Lo puso la sesión ", "Lo puso una sesión"),
	Title: "Una sesión relajó una regla", Sub: "Ya está en vigor. Si lo deshaces, vuelve a lo de antes y ninguna sesión podrá repetirlo", Mark: "Lo que envía una IA: con marca → sin marca",
	IsBack: "Deshecho, vuelve a lo de antes", Kept: "Se queda como tuyo",
	Limit: func(from, to string) string {
		n := most("sin límite", func(x string) string { return x })
		return "Mensajes por hora: " + n(from) + " → " + n(to)
	},
	Theirs: [2]string{"Lo que se pide en este chat", "Lo que se pide en este grupo"},
}
