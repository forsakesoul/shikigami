package words

import "fmt"

// WeCom is what the page of the messages that WeCom passes on says. It is a
// reminder with a draft: nobody is answered there, so it is never called on-call.
type WeCom struct {
	Name, See, RowOff, RowOn string
	Waits                    func(n int) string
	Switch, SwitchSub, Note  string
	// None: nothing was ever passed on. Still: and both switches are on.
	None, NoneSub, Still, Tell string
	Steps                      []string
	Reminder                   string
	Seen                       func(ago string) string
	Never, Look                string
	Troubles                   map[string]string
	Waiting, Nothing           string
	More, Drafting, Write      string
	NoDraft, Kinds             map[string]string
	Copy, Copied, Done, Again  string
	Groups, GroupsSub, Unsure  string
}

var wecomZh = WeCom{
	Name: "企业微信", See: "打开", RowOff: "没有打开。读企业微信转到微信的消息，拟好回复，由你自己发", RowOn: "已打开，还没有等你回的消息",
	Waits:  func(n int) string { return fmt.Sprintf("%d 个对话等你回", n) },
	Switch: "提醒并拟回复", SwitchSub: "单聊都会提醒，群在下面逐个选",
	Note: "可以读消息、拟回复。发送要你自己来，因为企业微信会处罚自动操作的账号。你在企业微信里已经回过的，这里可能看不出来。",
	None: "还没收到企业微信转来的消息", NoneSub: "先让式神用的那个微信关注你们企业的微信插件，再打开这两个开关：",
	Steps: []string{"你自己：在企业微信的消息通知设置里，关掉「仅在企业微信中接收消息」", "企业管理员：在管理后台的微信插件设置里，允许成员在微信里收聊天消息"},
	Still: "都打开了还是没有，可能是式神还认不出这些消息。这部分没有用真实账号试过，请告诉我们，不要贴聊天内容。", Tell: "去反馈",
	Reminder: "企业微信只转来了提醒，没有正文。要请管理员在微信插件设置里，允许成员在微信里收聊天消息。",
	Seen:     func(ago string) string { return "上次看：" + ago }, Never: "还没看过", Look: "再看一次",
	Troubles: map[string]string{"no_cli": "没有装 wechat-use，读不到微信。", "old": "你装的 wechat-use 还读不了企业微信的消息。要等它的下一版，现在不用做什么。", "closed": "式神用的那个微信没有打开，或者没有登录。", "busy": "微信正忙，过一会儿再读。", "shape": "wechat-use 给的内容看不懂，先升级它和式神。", "failed": "wechat-use 出错了，过一会儿再试。"},
	Waiting:  "等你回的", Nothing: "现在没有等你回的消息。",
	More: "前面还有更多，请到企业微信里看", Drafting: "正在拟回复…", Write: "回复",
	NoDraft: map[string]string{"run": "草稿没写出来，请自己写", "checks": "草稿没通过检查，请自己写", "quiet": "看起来不用回，或者要你来答", "unread": "发来的不是文字，请到企业微信里看", "who": "分不清是谁发的，没有拟"},
	Kinds:   map[string]string{"image": "[图片]", "file": "[文件]", "link": "[链接]", "reminder": "[只有提醒，没有正文]", "other": "[不是文字]"},
	Copy:    "复制并打开企业微信", Copied: "已复制。到企业微信里粘贴，由你发送。", Done: "完成", Again: "重新拟",
	Groups: "群", GroupsSub: "选中的群有人找你时才提醒。2000 人以上的全员群，企业微信不转。", Unsure: "分不清是群还是单聊",
}

var wecomEn = WeCom{
	Name: "WeCom", See: "Open", RowOff: "Off. It reads what WeCom passes on to WeChat and drafts replies, which you send yourself", RowOn: "On, nothing waits for you",
	Waits:  func(n int) string { return several(n, "chat") + " waiting for you" },
	Switch: "Remind me and draft replies", SwitchSub: "All direct chats; groups are chosen below",
	Note: "It can read messages and draft replies. You send them yourself, because WeCom restricts accounts that are automated. What you have already answered in WeCom may still show here.",
	None: "WeCom has not passed on any message yet", NoneSub: "Follow your company's WeChat plugin with the WeChat that Shikigami uses, then set these two switches:",
	Steps: []string{"You: in WeCom's notification settings, turn off “Receive messages only in WeCom”", "Your company's admin: in the WeChat plugin settings of the admin console, allow members to receive chat messages in WeChat"},
	Still: "Both set and still nothing? Shikigami may not recognise these messages yet. This has not been tried with a real account, so please tell us, without any chat content.", Tell: "Tell us",
	Reminder: "WeCom only passed on a reminder, without the text. Ask your admin to allow chat messages in WeChat, in the settings of the WeChat plugin.",
	Seen:     func(ago string) string { return "Last look: " + ago }, Never: "Not looked yet", Look: "Look again",
	Troubles: map[string]string{"no_cli": "wechat-use is not installed, so WeChat cannot be read.", "old": "Your wechat-use cannot read messages from WeCom yet. That needs its next version; there is nothing to do now.", "closed": "The WeChat that Shikigami uses is closed or not signed in.", "busy": "WeChat is busy; it is read again in a moment.", "shape": "The answer of wechat-use was not understood. Upgrade it and Shikigami.", "failed": "wechat-use failed. Try again later."},
	Waiting:  "Waiting for you", Nothing: "Nothing waits for you now.",
	More: "There is more before this. Please look in WeCom", Drafting: "Drafting a reply…", Write: "Reply",
	NoDraft: map[string]string{"run": "No draft came back, please write it yourself", "checks": "The draft failed the checks, please write it yourself", "quiet": "Seems to need no reply, or only you can answer", "unread": "Not a text message. Please look in WeCom", "who": "It is not clear who wrote this, so nothing was drafted"},
	Kinds:   map[string]string{"image": "[picture]", "file": "[file]", "link": "[link]", "reminder": "[only a reminder, no text]", "other": "[not a text]"},
	Copy:    "Copy and open WeCom", Copied: "Copied. Paste it in WeCom and send it yourself.", Done: "Done", Again: "Draft again",
	Groups: "Groups", GroupsSub: "In the groups you choose, you are reminded only when somebody needs you. WeCom does not pass on company-wide groups of more than 2,000 people.", Unsure: "May be a group or a direct chat",
}

var wecomJa = WeCom{
	Name: "WeCom", See: "開く", RowOff: "オフです。WeCom から WeChat に転送されたメッセージを読み、返信の下書きを作ります。送信は自分で行います", RowOn: "オン。返信待ちはありません",
	Waits:  func(n int) string { return fmt.Sprintf("返信待ちのチャットが %d 件", n) },
	Switch: "通知して下書きを作る", SwitchSub: "個人チャットはすべて対象です。グループは下で選びます",
	Note: "メッセージを読み、返信の下書きを作れます。WeCom は自動操作されたアカウントを制限するため、送信は自分で行ってください。WeCom で返信済みのものが、ここに残ることがあります。",
	None: "WeCom から転送されたメッセージはまだありません", NoneSub: "式神が使う WeChat で会社の WeChat プラグインをフォローし、次の 2 つを設定してください。",
	Steps: []string{"自分: WeCom の通知設定で「WeCom でのみメッセージを受信」をオフにする", "会社の管理者: 管理画面の WeChat プラグイン設定で、メンバーが WeChat でチャットを受信できるようにする"},
	Still: "両方設定しても届かない場合、式神がまだメッセージを認識できていない可能性があります。実際のアカウントでは未検証のため、お知らせください。チャットの内容は書かないでください。", Tell: "知らせる",
	Reminder: "WeCom から届いたのは通知だけで、本文がありません。WeChat プラグインの設定でチャットの受信を許可するよう、管理者に頼んでください。",
	Seen:     func(ago string) string { return "前回の確認: " + ago }, Never: "まだ確認していません", Look: "もう一度確認",
	Troubles: map[string]string{"no_cli": "wechat-use が入っていないため、WeChat を読めません。", "old": "お使いの wechat-use はまだ WeCom のメッセージを読めません。次のバージョンで対応します。今は何もする必要はありません。", "closed": "式神が使う WeChat が閉じているか、ログインしていません。", "busy": "WeChat が処理中です。少し後でもう一度読みます。", "shape": "wechat-use の応答を読み取れません。wechat-use と式神を更新してください。", "failed": "wechat-use でエラーが起きました。後でもう一度試してください。"},
	Waiting:  "返信待ち", Nothing: "返信待ちのメッセージはありません。",
	More: "これより前にもメッセージがあります。WeCom で確認してください", Drafting: "下書きを作成中…", Write: "返信",
	NoDraft: map[string]string{"run": "下書きができませんでした。自分で書いてください", "checks": "下書きが確認を通りませんでした。自分で書いてください", "quiet": "返信は不要か、本人しか答えられない内容のようです", "unread": "テキスト以外のメッセージです。WeCom で確認してください", "who": "誰が書いたか分からないため、下書きしていません"},
	Kinds:   map[string]string{"image": "[画像]", "file": "[ファイル]", "link": "[リンク]", "reminder": "[通知のみ、本文なし]", "other": "[テキスト以外]"},
	Copy:    "コピーして WeCom を開く", Copied: "コピーしました。WeCom に貼り付けて、自分で送信してください。", Done: "完了", Again: "書き直す",
	Groups: "グループ", GroupsSub: "選んだグループでは、あなたへの用件があるときだけ知らせます。2,000 人を超える全社グループは WeCom が転送しません。", Unsure: "グループか個人チャットか分かりません",
}

var wecomEs = WeCom{
	Name: "WeCom", See: "Abrir", RowOff: "Desactivado. Lee lo que WeCom reenvía a WeChat y prepara respuestas, que envías tú", RowOn: "Activado, nada te espera",
	Waits:  func(n int) string { return several(n, "chat") + " a la espera de tu respuesta" },
	Switch: "Avisarme y preparar respuestas", SwitchSub: "Todos los chats directos; los grupos se eligen abajo",
	Note: "Puede leer mensajes y preparar respuestas. Las envías tú, porque WeCom restringe las cuentas automatizadas. Lo que ya respondiste en WeCom puede seguir apareciendo aquí.",
	None: "WeCom aún no ha reenviado ningún mensaje", NoneSub: "Sigue el complemento de WeChat de tu empresa con el WeChat que usa Shikigami y ajusta estas dos opciones:",
	Steps: []string{"Tú: en los avisos de WeCom, desactiva «Recibir mensajes solo en WeCom»", "El administrador de tu empresa: en el complemento de WeChat de la consola, permite recibir los chats en WeChat"},
	Still: "¿Ambas ajustadas y nada? Puede que Shikigami aún no reconozca estos mensajes. No se ha probado con una cuenta real: cuéntanoslo, sin contenido de los chats.", Tell: "Contarlo",
	Reminder: "WeCom solo reenvió un aviso, sin el texto. Pide al administrador que permita recibir los chats en WeChat, en los ajustes del complemento de WeChat.",
	Seen:     func(ago string) string { return "Última revisión: " + ago }, Never: "Aún sin revisar", Look: "Revisar",
	Troubles: map[string]string{"no_cli": "wechat-use no está instalado y no se puede leer WeChat.", "old": "Tu wechat-use aún no puede leer los mensajes de WeCom. Hace falta su próxima versión; por ahora no hay nada que hacer.", "closed": "El WeChat que usa Shikigami está cerrado o sin sesión.", "busy": "WeChat está ocupado; se vuelve a leer en un momento.", "shape": "No se entendió la respuesta de wechat-use. Actualízalo, y también Shikigami.", "failed": "wechat-use falló. Inténtalo más tarde."},
	Waiting:  "Esperan tu respuesta", Nothing: "Ahora nada te espera.",
	More: "Hay más mensajes antes. Míralos en WeCom", Drafting: "Preparando una respuesta…", Write: "Respuesta",
	NoDraft: map[string]string{"run": "No llegó ningún borrador; escríbela tú", "checks": "El borrador no pasó las comprobaciones; escríbela tú", "quiet": "Parece que no necesita respuesta, o solo tú puedes darla", "unread": "No es un mensaje de texto. Míralo en WeCom", "who": "No está claro quién lo escribió; no se preparó nada"},
	Kinds:   map[string]string{"image": "[imagen]", "file": "[archivo]", "link": "[enlace]", "reminder": "[solo un aviso, sin texto]", "other": "[no es texto]"},
	Copy:    "Copiar y abrir WeCom", Copied: "Copiado. Pégalo en WeCom y envíalo tú.", Done: "Hecho", Again: "Otro borrador",
	Groups: "Grupos", GroupsSub: "En los grupos que elijas, se te avisa solo si alguien te necesita. WeCom no reenvía los grupos de toda la empresa de más de 2.000 personas.", Unsure: "Puede ser un grupo o un chat directo",
}
