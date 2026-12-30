package demo

import (
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// extraLines says what each is for, in the languages of the app.
var extraLines = map[string][4][2]string{
	"zh-Hans": {{"放 AI 会话的终端。有了它，式神能给接管的聊天和要办的邮件各开一个会话，你点一下就到；关了窗口照样在跑，闲着的能收起来省内存", "免费，由 Superlogical 提供。安装就表示同意它的使用条款"}, {"飞书官方的命令行，式神靠它收发飞书消息", "登录在后面连接飞书时进行"}, {"式神替你回微信就靠它", "不是腾讯的工具，微信有可能限制或封禁账号。要申请激活码，人工审核 1 到 24 小时，只能个人研究用"}, {"下一步：打开 Rex。想从式神直接跳到对应的标签，要在 Rex 的 Settings > General > Client Info 里打开 Remote Control，这一步只能你自己点"}},
	"en":      {{"A terminal for AI sessions. With it Shikigami opens a session for a covered chat or a mail to deal with, one click away. They go on with the window closed, and idle ones can be put away to free memory", "Free, made by Superlogical. By installing it you accept its terms"}, {"Lark's own command line, which Shikigami reads and sends with", "You sign in later, when you connect Lark"}, {"What Shikigami answers WeChat with", "Not a Tencent tool: WeChat may restrict or ban the account. It needs an activation code that a person approves within 1 to 24 hours, and is for personal research only"}, {"Next: open Rex. For Shikigami to take you straight to a tab, turn on Remote Control in Rex under Settings > General > Client Info. Only you can do that"}},
	"ja":      {{"AI セッション用のターミナル。式神が、任せたチャットや対応するメールごとにセッションを開き、クリックひとつで移れます。ウィンドウを閉じても動き続け、使っていないものはしまってメモリを空けられます", "無料、Superlogical 製。インストールすると利用規約に同意したことになります"}, {"Lark 公式のコマンド。式神が Lark の送受信に使います", "ログインは、あとで Lark を接続するときに行います"}, {"式神が WeChat に返信するために使います", "Tencent のツールではなく、アカウントが制限・停止されるおそれがあります。有効化コードの審査に 1〜24 時間かかり、個人の研究用途のみです"}, {"次は Rex を開いてください。式神から目的のタブへ直接移るには、Rex の Settings > General > Client Info で Remote Control をオンにします。これはご自身で行ってください"}},
	"es":      {{"Un terminal para sesiones de IA. Con él, Shikigami abre una sesión para un chat a su cargo o un correo por resolver, a un clic. Siguen con la ventana cerrada, y las inactivas se pueden guardar para liberar memoria", "Gratis, de Superlogical. Al instalarlo aceptas sus condiciones"}, {"La línea de comandos de Lark, con la que Shikigami lee y envía", "Entras más tarde, al conectar Lark"}, {"Con esto responde Shikigami en WeChat", "No es de Tencent: WeChat puede restringir o bloquear la cuenta. Requiere un código que una persona aprueba en 1 a 24 horas, y es solo para investigación personal"}, {"Ahora abre Rex. Para que Shikigami te lleve directo a una pestaña, activa Remote Control en Rex, en Settings > General > Client Info. Solo puedes hacerlo tú"}},
}

func extras(scene Scene, lang string) *desk.Extras {
	x := &desk.Extras{Looked: true}
	if scene != Fresh {
		return x
	}
	l := extraLines[lang]
	x.Items = []desk.Extra{
		{ID: "rex", Title: "Rex", MB: 55, On: true, Link: "https://www.superlogical.com/terms", Line: l[0][0], Note: l[0][1], Next: l[3][0], Best: true, State: "missing"},
		{ID: "lark-cli", Title: "lark-cli", MB: 16, On: true, Line: l[1][0], Note: l[1][1], State: "missing"},
		{ID: "wechat-use", Title: "wechat-use", MB: 41, Link: "https://github.com/leeguooooo/wechat-use", Line: l[2][0], Note: l[2][1], State: "missing"},
	}
	return x
}

// WithoutRex has it not installed, and where can is false not to be had.
func (d *Service) WithoutRex(can bool) {
	d.mu.Lock()
	d.fill()
	d.s.Rex, d.s.Extras = false, &desk.Extras{Looked: true}
	if r := d.s.Mail.Round; r != nil {
		r.Work = false
	}
	if can {
		d.s.Extras.Items = extras(Fresh, d.lang).Items[:1]
	}
	d.mu.Unlock()
	d.changed()
}

// offersRex is what shikigami does when something needs Rex: where it cannot be
// installed, or the user did not want it, the terminal of the system will do.
func (d *Service) offersRex() bool {
	i := slices.IndexFunc(d.s.Extras.Items, func(x desk.Extra) bool { return x.ID == "rex" })
	return !d.s.Rex && i >= 0 && !d.s.Extras.Items[i].Declined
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
			d.s.Rex = d.s.Rex || x.Items[i].ID == "rex"
			x.Items[i].State, x.Items[i].Fault, some = "here", "", true
		}
	}
	if !some {
		return errGone
	}
	d.s.Extras = &x
	return nil
}
