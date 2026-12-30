package demo

import (
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// extraLines says what each is for, in the languages of the app.
var extraLines = map[string][3][2]string{
	"zh-Hans": {{"终端。式神替你开的会话都在这里，关了窗口也不断", "免费，由 Superlogical 提供。安装就表示同意它的使用条款"}, {"飞书官方的命令行，式神靠它收发飞书消息", "登录在后面连接飞书时进行"}, {"式神替你回微信就靠它", "不是腾讯的工具，微信有可能限制或封禁账号。要申请激活码，人工审核 1 到 24 小时，只能个人研究用"}},
	"en":      {{"A terminal. The sessions Shikigami opens for you live here, also with the window closed", "Free, made by Superlogical. By installing it you accept its terms"}, {"Lark's own command line, which Shikigami reads and sends with", "You sign in later, when you connect Lark"}, {"What Shikigami answers WeChat with", "Not a Tencent tool: WeChat may restrict or ban the account. It needs an activation code that a person approves within 1 to 24 hours, and is for personal research only"}},
	"ja":      {{"ターミナル。式神が開くセッションはここに入り、ウィンドウを閉じても続きます", "無料、Superlogical 製。インストールすると利用規約に同意したことになります"}, {"Lark 公式のコマンド。式神が Lark の送受信に使います", "ログインは、あとで Lark を接続するときに行います"}, {"式神が WeChat に返信するために使います", "Tencent のツールではなく、アカウントが制限・停止されるおそれがあります。有効化コードの審査に 1〜24 時間かかり、個人の研究用途のみです"}},
	"es":      {{"Un terminal. Aquí viven las sesiones que abre Shikigami, también con la ventana cerrada", "Gratis, de Superlogical. Al instalarlo aceptas sus condiciones"}, {"La línea de comandos de Lark, con la que Shikigami lee y envía", "Entras más tarde, al conectar Lark"}, {"Con esto responde Shikigami en WeChat", "No es de Tencent: WeChat puede restringir o bloquear la cuenta. Requiere un código que una persona aprueba en 1 a 24 horas, y es solo para investigación personal"}},
}

func extras(scene Scene, lang string) *desk.Extras {
	x := &desk.Extras{Looked: true}
	if scene != Fresh {
		return x
	}
	l := extraLines[lang]
	x.Items = []desk.Extra{
		{ID: "rex", Title: "Rex", MB: 55, On: true, Link: "https://www.superlogical.com/terms", Line: l[0][0], Note: l[0][1], State: "missing"},
		{ID: "lark-cli", Title: "lark-cli", MB: 16, On: true, Line: l[1][0], Note: l[1][1], State: "missing"},
		{ID: "wechat-use", Title: "wechat-use", MB: 41, Link: "https://github.com/leeguooooo/wechat-use", Line: l[2][0], Note: l[2][1], State: "missing"},
	}
	return x
}

// Extra sets how one of the recommended programs stands.
func (d *Service) Extra(id, state, fault string, percent int) {
	d.mu.Lock()
	d.fill()
	x := *d.s.Extras
	x.Items, x.Busy = slices.Clone(x.Items), state == "works"
	for i := range x.Items {
		if x.Items[i].ID == id {
			x.Items[i].State, x.Items[i].Fault, x.Items[i].Percent = state, fault, percent
		}
	}
	d.s.Extras = &x
	d.mu.Unlock()
	d.changed()
}

// getExtras has them there at once. Nothing is installed.
func (d *Service) getExtras(ids string) error {
	x, some := *d.s.Extras, false
	x.Items = slices.Clone(x.Items)
	for i := range x.Items {
		if slices.Contains(strings.Fields(ids), x.Items[i].ID) {
			x.Items[i].State, x.Items[i].Fault, some = "here", "", true
		}
	}
	if !some {
		return errGone
	}
	d.s.Extras = &x
	return nil
}
