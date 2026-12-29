package words

import "strings"

// AI is what the app says of the program that reads and writes for the user.
type AI struct {
	// Which asks for one, Sub says what that means.
	Which, Sub                    string
	Ready, SignedOut, Here, Relay string
	None, NoneSub, Again          string
	Model, Use                    string
	Setting, SettingSub, Changed  string
}

// Named puts the name of the AI where a text speaks of it. Without a name it
// is just AI.
func Named(text, ai string) string {
	if ai == "" {
		ai = "AI"
	}
	return strings.ReplaceAll(text, "{AI}", ai)
}

var aiZh = AI{
	Which: "用哪个 AI 来学习？", Sub: "聊天内容会交给它，用的是你在那里的额度。它只能读和回答，动不了你的电脑。",
	Ready: "已登录", SignedOut: "装了，还没登录", Here: "正在这台 Mac 上运行", Relay: "内容会转给下面选的模型",
	None: "没找到能用的 AI", NoneSub: "装好并登录 Claude Code、Codex、OpenCode、Pi 中的任何一个，或者打开 Ollama、LM Studio、magpie，再点「重新找」。", Again: "重新找",
	Model: "模型", Use: "用它学习",
	Setting: "用哪个 AI", SettingSub: "学习、拟回复、看邮件和认日程都用它", Changed: "已经换好",
}

var aiEn = AI{
	Which: "Which AI should learn?", Sub: "It gets the text of the chats, and your allowance there is used. It can only read and answer, and cannot touch your computer.",
	Ready: "Signed in", SignedOut: "Installed, not signed in", Here: "Running on this Mac", Relay: "Passes the text on to the model chosen below",
	None: "No AI found to use", NoneSub: "Install and sign in to any of Claude Code, Codex, OpenCode and Pi, or open Ollama, LM Studio or magpie. Then look again.", Again: "Look again",
	Model: "Model", Use: "Learn with it",
	Setting: "Which AI", SettingSub: "It learns, drafts replies, goes through mail and finds dates", Changed: "Changed",
}

var aiJa = AI{
	Which: "どの AI で学びますか？", Sub: "チャットの内容はその AI に渡り、そちらの利用枠を使います。読んで答えるだけで、パソコンの操作はできません。",
	Ready: "ログイン済み", SignedOut: "インストール済み、未ログイン", Here: "この Mac で動作中", Relay: "内容を下で選んだモデルに渡します",
	None: "使える AI が見つかりません", NoneSub: "Claude Code、Codex、OpenCode、Pi のどれかを入れてログインするか、Ollama、LM Studio、magpie を開いてから、もう一度探してください。", Again: "もう一度探す",
	Model: "モデル", Use: "これで学ぶ",
	Setting: "使う AI", SettingSub: "学習、返信の下書き、メールの確認、予定の検出に使います", Changed: "切り替えました",
}

var aiEs = AI{
	Which: "¿Con qué IA aprender?", Sub: "Recibe el texto de los chats y gasta tu cuota allí. Solo puede leer y responder; no puede tocar tu ordenador.",
	Ready: "Sesión iniciada", SignedOut: "Instalada, sin sesión", Here: "En marcha en este Mac", Relay: "Pasa el texto al modelo elegido abajo",
	None: "No se encontró ninguna IA", NoneSub: "Instala Claude Code, Codex, OpenCode o Pi e inicia sesión, o abre Ollama, LM Studio o magpie. Después busca otra vez.", Again: "Buscar otra vez",
	Model: "Modelo", Use: "Aprender con ella",
	Setting: "Qué IA usar", SettingSub: "Aprende, redacta respuestas, revisa el correo y detecta fechas", Changed: "Cambiada",
}
