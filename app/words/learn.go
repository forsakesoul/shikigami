package words

import "fmt"

// Learn is where the learning from chats stands.
type Learn struct {
	// Held: it is paused with the rest, or only where on-call itself is.
	Held func(all bool) string
	// Nothing: looked, and there was hardly anything new.
	Nothing func(ago string) string
	// Waits is why it stands still, by desk.Sweep.Why.
	Waits  map[string]string
	Unread func(app string) string
	// Guesses leads to those that wait for the user, Everyone back.
	Guesses  func(n int) string
	Everyone string
}

func held(all, some string) func(bool) string {
	return func(every bool) string {
		if every {
			return all
		}
		return some
	}
}

var learnZh = Learn{
	Held:    held("已全部暂停，学习也停着", "值班暂停着，学习也停着"),
	Nothing: func(ago string) string { return ago + "看过，没什么新的" },
	Waits:   map[string]string{"busy": "电脑正忙，过几分钟接着来", "records": "先翻一遍这台电脑上的会话记录，可能要半小时", "unread": "现在读不到微信，能读了就接着来", "account": "微信换了账号，换回来才接着学", "today": "今天的次数用完了，明天接着学"},
	Unread:  named("现在读不到%s，能读了就接着学"),
	Guesses: func(n int) string { return fmt.Sprintf("%d 条猜测等你确认", n) }, Everyone: "看所有人",
}

var learnEn = Learn{
	Held:    held("Everything is paused, and learning too", "On-call is paused, and learning too"),
	Nothing: func(ago string) string { return "Looked " + ago + ", hardly anything new" },
	Waits:   map[string]string{"busy": "This computer is busy. It goes on in a few minutes", "records": "First it goes through the sessions on this computer, which can take half an hour", "unread": "WeChat cannot be read now. It goes on once it can", "account": "WeChat has another account now. It goes on with the first one", "today": "Today's questions are used up. It goes on tomorrow"},
	Unread:  named("%s cannot be read now. It goes on once it can"),
	Guesses: func(n int) string {
		if n == 1 {
			return "1 guess to confirm"
		}
		return fmt.Sprintf("%d guesses to confirm", n)
	}, Everyone: "Show everyone",
}

var learnJa = Learn{
	Held: held("すべて一時停止中です。学習も止まっています", "当番は一時停止中です。学習も止まっています"),
	Nothing: func(ago string) string {
		return "前回：" + ago + "。新しい内容はほとんどありません"
	},
	Waits:   map[string]string{"busy": "パソコンが混み合っています。数分後に続けます", "records": "先にこのパソコンのセッション記録を調べます。30 分ほどかかることがあります", "unread": "今は WeChat を読めません。読めるようになれば続けます", "account": "WeChat が別のアカウントです。元に戻すと続けます", "today": "今日の回数を使い切りました。明日続けます"},
	Unread:  named("今は %s を読めません。読めるようになれば続けます"),
	Guesses: func(n int) string { return fmt.Sprintf("推測 %d 件が確認待ち", n) }, Everyone: "全員を表示",
}

var learnEs = Learn{
	Held: held("Todo está en pausa, y el aprendizaje también", "La guardia está en pausa, y el aprendizaje también"),
	Nothing: func(ago string) string {
		return "Última lectura " + ago + ", casi nada nuevo"
	},
	Waits:  map[string]string{"busy": "El ordenador está ocupado. Sigue en unos minutos", "records": "Primero revisa las sesiones de este ordenador; puede tardar media hora", "unread": "Ahora no se puede leer WeChat. Sigue cuando se pueda", "account": "WeChat tiene otra cuenta. Sigue cuando vuelva la primera", "today": "Se acabaron las preguntas de hoy. Sigue mañana"},
	Unread: named("Ahora no se puede leer %s. Sigue cuando se pueda"),
	Guesses: func(n int) string {
		if n == 1 {
			return "1 suposición por confirmar"
		}
		return fmt.Sprintf("%d suposiciones por confirmar", n)
	}, Everyone: "Ver a todos",
}
