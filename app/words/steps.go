package words

// Steps is the window that leads through connecting a chat app. What each step
// says comes from the service.
type Steps struct {
	Title              func(app string) string
	Agree, Next, Again string
	Cut, Close         string
	// Watching stands under the fields while they fill in by themselves.
	Watching string
}

var (
	stepsZh = Steps{Title: func(app string) string { return "连接 " + app }, Agree: "知道了，继续", Next: "下一步", Again: "再来一次", Cut: "断开", Close: "关闭", Watching: "在等你复制。只认这一步要的，别的不留"}
	stepsEn = Steps{Title: func(app string) string { return "Connect " + app }, Agree: "I understand, go on", Next: "Next", Again: "Try again", Cut: "Disconnect", Close: "Close", Watching: "Waiting for you to copy. Only what this step asks for is taken, nothing else is kept"}
	stepsJa = Steps{Title: func(app string) string { return app + " を接続" }, Agree: "理解して続ける", Next: "次へ", Again: "もう一度", Cut: "切断", Close: "閉じる", Watching: "コピーを待っています。この手順に必要なものだけを受け取り、ほかは保存しません"}
	stepsEs = Steps{Title: func(app string) string { return "Conectar " + app }, Agree: "Entendido, seguir", Next: "Siguiente", Again: "Reintentar", Cut: "Desconectar", Close: "Cerrar", Watching: "Esperando a que copies. Solo se toma lo que pide este paso, nada más se guarda"}
)
