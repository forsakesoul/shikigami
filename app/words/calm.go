package words

import "fmt"

// Calm is the questions of the sessions that have no hurry.
type Calm struct {
	Title, Sub, Write, Told string
	Send                    func(n int) string
}

var calmZh = Calm{
	Title: "不急，有空再答", Sub: "几个可以一起答，空着的留到下次。答完会告诉对应的会话", Write: "写回答", Told: "已告诉会话",
	Send: func(n int) string {
		if n < 2 {
			return "发出"
		}
		return fmt.Sprintf("发出 %d 条", n)
	},
}

var calmEn = Calm{
	Title: "No hurry", Sub: "Answer several at once; empty ones stay. Each session is told its answer", Write: "Write an answer", Told: "The session was told",
	Send: func(n int) string {
		if n < 2 {
			return "Send"
		}
		return fmt.Sprintf("Send %d", n)
	},
}

var calmJa = Calm{
	Title: "急ぎではない質問", Sub: "まとめて答えられます。空欄のものは残ります。答えはそれぞれのセッションに伝えます", Write: "回答を書く", Told: "セッションに伝えました",
	Send: func(n int) string {
		if n < 2 {
			return "送る"
		}
		return fmt.Sprintf("%d 件を送る", n)
	},
}

var calmEs = Calm{
	Title: "Sin prisa", Sub: "Responde a varias a la vez; las vacías se quedan. Cada sesión recibe su respuesta", Write: "Escribe una respuesta", Told: "Se avisó a la sesión",
	Send: func(n int) string {
		if n < 2 {
			return "Enviar"
		}
		return fmt.Sprintf("Enviar %d", n)
	},
}
