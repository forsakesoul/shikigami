package words

import (
	"fmt"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Board is what is open, and the sessions that the AI's own check stopped.
type Board struct {
	Title, InWork, WaitsYou, Answered, Tick string
	WaitsOn, Next, Stopped, Asks            func(string) string
	More                                    func(n int) string
	// Seen takes a session that waits off the list.
	Seen string
	// Answer is the hint in an empty line, Send its button, Sent said after it.
	Answer, Send, Sent string
	Where              func(window string, tab int, name string) string
	// Advised marks the choice a session would take. Took says that it went
	// ahead with it; Fine keeps that, and Change shows the choices again.
	Advised, Fine, Change string
	Took                  func(string) string
	// OnOthers is how many wait for somebody else.
	OnOthers func(n int) string
	// Wanted: somebody waits for it. Untold: it is done and they do not know.
	Wanted, Untold func(string) string
	// Making stands while a code is made, Till while it is shown.
	Making, CopyCode string
	// Late: the time somebody named for it is over.
	Late string
	Till func(minutes int) string
}

// Waits says whom it waits for.
func (x Board) Waits(o desk.Pending) string {
	switch {
	case o.Ready:
		return x.Untold(o.For)
	case o.For != "":
		return x.Wanted(o.For)
	case o.Answered:
		return x.Answered
	case o.Waits == "":
		return x.InWork
	case o.Waits == "me":
		return x.WaitsYou
	}
	return x.WaitsOn(o.Waits)
}

var boardZh = Board{
	Title: "手上的事", InWork: "在做", WaitsYou: "在等你", Answered: "对方已经回了", Tick: "办完了",
	WaitsOn: named("在等 %s"), Next: named("下一步：%s"), Stopped: named("「%s」被 AI 自己的检查拦下，要你在它的标签里说一句"), Asks: named("「%s」停在它的标签里等你"),
	More: func(n int) string { return fmt.Sprintf("还有 %d 件", n) },
	Seen: "知道了", Answer: "回它一句…", Send: "发过去", Sent: "已发给那个会话", Where: where("在 Rex 里", "在 Rex 的窗口「%s」里", "，第 %d 个标签", "「%s」"),
	Advised: "建议", Fine: "就这样", Change: "改一下", Took: named("没等到你，已按 %s 先做"), OnOthers: func(n int) string { return fmt.Sprintf("%d 件在等别人", n) },
	Wanted: named("%s 在等这件"), Untold: named("做好了，还没告诉 %s"),
	Late: "到时间了", Making: "正在生成，马上就好…", CopyCode: "复制", Till: func(n int) string { return fmt.Sprintf("还有 %d 分钟有效", n) },
}

var boardEn = Board{
	Title: "In hand", InWork: "in work", WaitsYou: "waits for you", Answered: "they have answered", Tick: "Done",
	WaitsOn: named("waits for %s"), Next: named("next: %s"), Stopped: named("%s was stopped by the AI's own check and needs your word in its tab"), Asks: named("%s waits for you in its tab"),
	More: oneOrMany("1 more", "%d more"),
	Seen: "Got it", Answer: "Answer it…", Send: "Send", Sent: "Sent to the session", Where: where("In Rex", "In the Rex window “%s”", ", tab %d", ": %s"),
	Advised: "advised", Fine: "Fine", Change: "Change", Took: named("You were away, so it went ahead with %s"), OnOthers: oneOrMany("1 waits for somebody else", "%d wait for others"),
	Wanted: named("%s waits for this"), Untold: named("done, but %s has not been told"),
	Late: "due by now", Making: "Being made, one moment…", CopyCode: "Copy", Till: oneOrMany("good for 1 more minute", "good for %d more minutes"),
}

var boardJa = Board{
	Title: "進行中の件", InWork: "作業中", WaitsYou: "あなた待ち", Answered: "返事が来ています", Tick: "完了",
	WaitsOn: named("%s 待ち"), Next: named("次：%s"), Stopped: named("「%s」は AI 自身のチェックで止まりました。タブでひとこと必要です"), Asks: named("「%s」がタブであなたを待っています"),
	More: func(n int) string { return fmt.Sprintf("ほか %d 件", n) },
	Seen: "了解", Answer: "返事を書く…", Send: "送る", Sent: "セッションに送りました", Where: where("Rex の中", "Rex のウインドウ「%s」", "、左から %d 番目のタブ", "「%s」"),
	Advised: "おすすめ", Fine: "このままで", Change: "変える", Took: named("返事がなかったため、%s で先に進めました"), OnOthers: func(n int) string { return fmt.Sprintf("ほかの人待ち %d 件", n) },
	Wanted: named("%s が待っています"), Untold: named("できましたが、%s にまだ伝えていません"),
	Late: "期限です", Making: "作成中です。少しお待ちください…", CopyCode: "コピー", Till: func(n int) string { return fmt.Sprintf("あと %d 分有効", n) },
}

var boardEs = Board{
	Title: "Entre manos", InWork: "en curso", WaitsYou: "te espera", Answered: "ya han respondido", Tick: "Hecho",
	WaitsOn: named("espera a %s"), Next: named("después: %s"), Stopped: named("La propia comprobación de la IA detuvo «%s»; necesita tu palabra en su pestaña"), Asks: named("«%s» te espera en su pestaña"),
	More: oneOrMany("1 más", "%d más"),
	Seen: "Entendido", Answer: "Respóndele…", Send: "Enviar", Sent: "Enviado a la sesión", Where: where("En Rex", "En la ventana «%s» de Rex", ", pestaña %d", ": %s"),
	Advised: "recomendado", Fine: "Está bien", Change: "Cambiar", Took: named("No respondías, así que siguió con %s"), OnOthers: oneOrMany("1 espera a otra persona", "%d esperan a otras personas"),
	Wanted: named("%s espera esto"), Untold: named("hecho, falta avisar a %s"),
	Late: "ya tocaba", Making: "Creándolo, un momento…", CopyCode: "Copiar", Till: oneOrMany("válido 1 minuto más", "válido %d minutos más"),
}

// where puts together what is known of the place of a tab.
func where(rex, in, nth, called string) func(string, int, string) string {
	return func(window string, tab int, name string) string {
		out := rex
		if window != "" {
			out = fmt.Sprintf(in, window)
		}
		out += fmt.Sprintf(nth, tab)
		if name != "" {
			out += fmt.Sprintf(called, name)
		}
		return out
	}
}
