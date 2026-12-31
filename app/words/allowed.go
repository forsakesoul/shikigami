package words

import "strconv"

// Allowed is for what the user allowed: the list in the settings, the plugins,
// and how a session follows a group.
type Allowed struct {
	Title, Sub, None, End string
	// What each kind is, and what it lets a session do.
	Mandate, Reads, ReadsSub, Inbound, InboundSub string
	Note                                          func(note string) string
	NoteTo                                        func(who string) string // empty for every colleague
	Used                                          func(n int) string
	Until                                         func(when string) string

	Except, ExceptSub string
	Include           func(name string) string

	Plugins, PluginsSub, Changed, Drop string

	Follow                          [2]string // a person, a group
	Wakes                           string
	Mine                            string
	All                             [2]string
	Words                           func(list string) string
	Bots                            func(n string) string
	Keep, Week                      string
	Acks                            string
	Results                         func(minutes int) string
	Trusted, TrustedSub, Plain      string
	Wish, WishSub                   string
	Told, ToldSub, Show, Hide       string
	Ended, Dropped, Included, Reset string
}

var allowedZh = Allowed{
	Title: "正在生效的许可", Sub: "你同意过、现在还有效的", None: "现在没有", End: "收回",
	Mandate: "放手做一件事", Reads: "自己查资料", ReadsSub: "只读的查询不再逐次问你", Inbound: "Claude 直接收消息",
	InboundSub: "别的程序和会话发来的消息不用你批准。收回会改 Claude 的设置，改之前先备份；开着的会话重启后才生效",
	Note:       func(x string) string { return "可以引用笔记「" + x + "」" },
	NoteTo: func(x string) string {
		if x == "" {
			return "回复同事时"
		}
		return "回复「" + x + "」时"
	},
	Until:  func(x string) string { return "到 " + x + " 为止" },
	Used:   func(n int) string { return "用过 " + strconv.Itoa(n) + " 次" },
	Except: "不包括这些同事", ExceptSub: "你单独取消过信任，「信任所有同事」不算他们", Include: func(x string) string { return "重新信任 " + x },
	Plugins: "能让会话运行的插件", PluginsSub: "会话每次要运行，仍然先问你", Changed: "文件变过，已停用。要用请重新添加", Drop: "移除",
	Follow: [2]string{"会话怎么跟这个聊天", "会话怎么跟这个群"}, Wakes: "什么消息叫醒会话",
	Mine: "@ 你的、回复你的", All: [2]string{"对方的每条消息", "群里的每条消息"},
	Words: func(x string) string { return "提到" + x },
	Bots: func(n string) string {
		if n == "all" {
			return "机器人发的"
		}
		return n + " 个指定的机器人发的"
	},
	Keep: "没有新消息也一直跟着", Week: "一周没有新消息就不再跟",
	Acks: "只说「收到」的不叫醒", Results: func(n int) string { return "只报结果的，攒 " + strconv.Itoa(n) + " 分钟再一起叫醒" },
	Trusted: "信任这个群", TrustedSub: "不限发送条数，答应事情前不先问你", Plain: "改回默认",
	Wish: "你的要求", WishSub: "会话接手时收到的",
	Told: "会话收到的说明", ToldSub: "跟着消息一起给会话，由式神按上面的设置生成", Show: "查看", Hide: "收起",
	Ended: "已收回", Dropped: "已移除", Included: "已重新信任", Reset: "已改回默认",
}

var allowedEn = Allowed{
	Title: "In force now", Sub: "What you agreed to and still holds", None: "Nothing now", End: "Take back",
	Mandate: "Free to do one job", Reads: "Look things up", ReadsSub: "Reading only, without asking each time", Inbound: "Claude takes in messages",
	InboundSub: "What other programs and sessions send needs no approval. Taking it back changes Claude’s settings, after a backup; open sessions need a restart",
	Note:       func(x string) string { return "May quote the note “" + x + "”" },
	NoteTo: func(x string) string {
		if x == "" {
			return "to colleagues"
		}
		return "to " + x
	},
	Until: func(x string) string { return "until " + x },
	Used: func(n int) string {
		if n == 1 {
			return "used once"
		}
		return "used " + strconv.Itoa(n) + " times"
	},
	Except: "Except these colleagues", ExceptSub: "You stopped trusting them one by one", Include: func(x string) string { return "Trust " + x + " again" },
	Plugins: "Plugins that sessions can run", PluginsSub: "You are still asked before each run", Changed: "Its files changed, so it is off. Add it again to use it", Drop: "Remove",
	Follow: [2]string{"How the session follows this chat", "How the session follows this group"}, Wakes: "What wakes the session",
	Mine: "mentions of you and replies to you", All: [2]string{"every message", "every message in the group"},
	Words: func(x string) string { return "the words " + x },
	Bots: func(n string) string {
		switch n {
		case "all":
			return "bots"
		case "1":
			return "1 chosen bot"
		}
		return n + " chosen bots"
	},
	Keep: "It stays, also without new messages", Week: "It stops after a week without a message",
	Acks: "A mere “got it” does not wake it", Results: func(n int) string { return "Mere results are collected for " + strconv.Itoa(n) + " min" },
	Trusted: "This group is trusted", TrustedSub: "No limit on messages, and no question before it promises something", Plain: "Back to default",
	Wish: "What you want here", WishSub: "The session got it when it took over",
	Told: "What the session is told", ToldSub: "Comes with the messages. Shikigami writes it from the settings above", Show: "Show", Hide: "Hide",
	Ended: "Taken back", Dropped: "Removed", Included: "Trusted again", Reset: "Back to default",
}

var allowedJa = Allowed{
	Title: "有効な許可", Sub: "承認済みで、今も有効なもの", None: "今はありません", End: "取り消す",
	Mandate: "作業をまかせる", Reads: "自分で調べる", ReadsSub: "読み取りだけの操作は、毎回確認しません", Inbound: "Claude がそのままメッセージを受け取る",
	InboundSub: "ほかのプログラムやセッションからのメッセージに承認が要りません。取り消すと、バックアップのうえ Claude の設定を変更します。開いているセッションは再起動後に有効になります",
	Note:       func(x string) string { return "メモ「" + x + "」を引用できる" },
	NoteTo: func(x string) string {
		if x == "" {
			return "同僚への返信で"
		}
		return "「" + x + "」への返信で"
	},
	Until:  func(x string) string { return x + " まで" },
	Used:   func(n int) string { return strconv.Itoa(n) + " 回使用" },
	Except: "対象外の同僚", ExceptSub: "個別に信頼を外した人です", Include: func(x string) string { return x + " をもう一度信頼" },
	Plugins: "セッションが実行できるプラグイン", PluginsSub: "実行のたびに確認します", Changed: "ファイルが変わったため停止中。使うには追加し直してください", Drop: "外す",
	Follow: [2]string{"セッションの見守り方", "セッションの見守り方"}, Wakes: "セッションを起こすもの",
	Mine: "自分へのメンションと返信", All: [2]string{"相手のすべてのメッセージ", "グループのすべてのメッセージ"},
	Words: func(x string) string { return x + " を含むもの" },
	Bots: func(n string) string {
		if n == "all" {
			return "ボット"
		}
		return "指定したボット " + n + " 件"
	},
	Keep: "新しいメッセージがなくても見守り続ける", Week: "1 週間メッセージがなければ終了",
	Acks: "「了解」だけでは起こさない", Results: func(n int) string {
		return "結果の報告だけなら " + strconv.Itoa(n) + " 分まとめてから起こす"
	},
	Trusted: "このグループを信頼", TrustedSub: "送信数の上限がなく、約束の前にも確認しません", Plain: "標準に戻す",
	Wish: "自分の要望", WishSub: "引き継いだときにセッションに渡したもの",
	Told: "セッションへの説明", ToldSub: "メッセージと一緒に渡します。上の設定から式神が作ります", Show: "表示", Hide: "閉じる",
	Ended: "取り消しました", Dropped: "外しました", Included: "もう一度信頼しました", Reset: "標準に戻しました",
}

var allowedEs = Allowed{
	Title: "Permisos en vigor", Sub: "Lo que aceptaste y sigue valiendo", None: "Ninguno ahora", End: "Retirar",
	Mandate: "Vía libre para un trabajo", Reads: "Consultar por su cuenta", ReadsSub: "Solo lectura, sin preguntar cada vez", Inbound: "Claude recibe mensajes directamente",
	InboundSub: "Lo que envían otros programas y sesiones no necesita tu aprobación. Al retirarlo se cambia el ajuste de Claude, con copia previa; las sesiones abiertas hay que reiniciarlas",
	Note:       func(x string) string { return "Puede citar la nota «" + x + "»" },
	NoteTo: func(x string) string {
		if x == "" {
			return "a colegas"
		}
		return "a " + x
	},
	Until: func(x string) string { return "hasta el " + x },
	Used: func(n int) string {
		if n == 1 {
			return "usado una vez"
		}
		return "usado " + strconv.Itoa(n) + " veces"
	},
	Except: "Salvo estos colegas", ExceptSub: "Dejaste de confiar en ellos uno a uno", Include: func(x string) string { return "Volver a confiar en " + x },
	Plugins: "Complementos que las sesiones pueden usar", PluginsSub: "Se te pregunta antes de cada uso", Changed: "Sus archivos cambiaron y está desactivado. Añádelo otra vez para usarlo", Drop: "Quitar",
	Follow: [2]string{"Cómo sigue la sesión este chat", "Cómo sigue la sesión este grupo"}, Wakes: "Qué despierta a la sesión",
	Mine: "menciones y respuestas a ti", All: [2]string{"todos los mensajes", "todos los mensajes del grupo"},
	Words: func(x string) string { return "las palabras " + x },
	Bots: func(n string) string {
		switch n {
		case "all":
			return "bots"
		case "1":
			return "1 bot elegido"
		}
		return n + " bots elegidos"
	},
	Keep: "Sigue aunque no haya mensajes", Week: "Lo deja tras una semana sin mensajes",
	Acks: "Un simple «recibido» no la despierta", Results: func(n int) string { return "Los simples resultados se juntan durante " + strconv.Itoa(n) + " min" },
	Trusted: "Grupo de confianza", TrustedSub: "Sin límite de mensajes y sin preguntarte antes de prometer algo", Plain: "Volver a lo normal",
	Wish: "Lo que quieres aquí", WishSub: "La sesión lo recibió al hacerse cargo",
	Told: "Lo que se le dice a la sesión", ToldSub: "Llega con los mensajes. Shikigami lo escribe según los ajustes de arriba", Show: "Ver", Hide: "Ocultar",
	Ended: "Retirado", Dropped: "Quitado", Included: "Vuelves a confiar", Reset: "Vuelve a lo normal",
}
