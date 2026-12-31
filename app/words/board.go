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
}

// Waits says whom it waits for.
func (x Board) Waits(o desk.Pending) string {
	switch {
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
}

var boardEn = Board{
	Title: "In hand", InWork: "in work", WaitsYou: "waits for you", Answered: "they have answered", Tick: "Done",
	WaitsOn: named("waits for %s"), Next: named("next: %s"), Stopped: named("%s was stopped by the AI's own check and needs your word in its tab"), Asks: named("%s waits for you in its tab"),
	More: oneOrMany("1 more", "%d more"),
	Seen: "Got it", Answer: "Answer it…", Send: "Send", Sent: "Sent to the session", Where: where("In Rex", "In the Rex window “%s”", ", tab %d", ": %s"),
}

var boardJa = Board{
	Title: "進行中の件", InWork: "作業中", WaitsYou: "あなた待ち", Answered: "返事が来ています", Tick: "完了",
	WaitsOn: named("%s 待ち"), Next: named("次：%s"), Stopped: named("「%s」は AI 自身のチェックで止まりました。タブでひとこと必要です"), Asks: named("「%s」がタブであなたを待っています"),
	More: func(n int) string { return fmt.Sprintf("ほか %d 件", n) },
	Seen: "了解", Answer: "返事を書く…", Send: "送る", Sent: "セッションに送りました", Where: where("Rex の中", "Rex のウインドウ「%s」", "、左から %d 番目のタブ", "「%s」"),
}

var boardEs = Board{
	Title: "Entre manos", InWork: "en curso", WaitsYou: "te espera", Answered: "ya han respondido", Tick: "Hecho",
	WaitsOn: named("espera a %s"), Next: named("después: %s"), Stopped: named("La propia comprobación de la IA detuvo «%s»; necesita tu palabra en su pestaña"), Asks: named("«%s» te espera en su pestaña"),
	More: oneOrMany("1 más", "%d más"),
	Seen: "Entendido", Answer: "Respóndele…", Send: "Enviar", Sent: "Enviado a la sesión", Where: where("En Rex", "En la ventana «%s» de Rex", ", pestaña %d", ": %s"),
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
