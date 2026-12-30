package words

// Steps is the window that leads through connecting a chat app. What each step
// says comes from the service.
type Steps struct {
	Title              func(app string) string
	Agree, Next, Again string
	Cut, Close         string
}

var (
	stepsZh = Steps{Title: func(app string) string { return "连接 " + app }, Agree: "知道了，继续", Next: "下一步", Again: "再来一次", Cut: "断开", Close: "关闭"}
	stepsEn = Steps{Title: func(app string) string { return "Connect " + app }, Agree: "I understand, go on", Next: "Next", Again: "Try again", Cut: "Disconnect", Close: "Close"}
	stepsJa = Steps{Title: func(app string) string { return app + " を接続" }, Agree: "理解して続ける", Next: "次へ", Again: "もう一度", Cut: "切断", Close: "閉じる"}
	stepsEs = Steps{Title: func(app string) string { return "Conectar " + app }, Agree: "Entendido, seguir", Next: "Siguiente", Again: "Reintentar", Cut: "Desconectar", Close: "Cerrar"}
)
