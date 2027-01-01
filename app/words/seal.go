package words

// Seal is for a phone that agrees for the user: registering it, on its own
// screen and on the Mac's, and what it then asks. The buttons that open it stand
// in SignIn and at a request.
type Seal struct {
	// The question on the phone, before the first yes of this kind.
	Title, Sub, Start, Later string
	// Offer leads there while a tap still does.
	Offer          string
	Code, CodeSub  string
	No, Done       string
	NoFace, MacOld string
	// The row in the phone's settings.
	Row, On, Off string
	// Work is the title over a request, and Yes its button. Week stands where a
	// Mac's yes for a whole project would hold for longer.
	Work, Yes, Week string
	Agree           func(from string) string
	NotYou          string
	// On the Mac: the question about a phone, and what its row says.
	Asks, AsksSub   func(phone string) string
	Same, Can, Back string
	By              func(phone string) string
	// Prove stands in the panel of the system for Touch ID, after "Shikigami is
	// trying to".
	Prove func(phone string) string
}

var sealZh = Seal{
	Title:   "先登记这台手机",
	Sub:     "登记以后，刷脸或按指纹就能让会话登录网站。删数据、花钱、给权限和密钥、发生产，也要这样确认是你本人才算同意，在你所有手机上都一样。点「登记」，再到 Mac 上打开式神，核对同一串码，只做一次。别的请示照常在手机上点，在 Mac 上也都能同意。",
	Offer:   "登记这台手机，以后刷脸同意",
	Start:   "登记",
	Later:   "以后再说",
	Code:    "到 Mac 上核对这串码",
	CodeSub: "打开 Mac 上的式神，窗口里是同一串码才点「允许」，再用触控 ID 或 Mac 的登录密码确认，远程连着 Mac 的屏幕也行。10 分钟内有效。",
	No:      "没登记上。Mac 上没有同意，或者超过了 10 分钟。可以再点一次「登记」。",
	Done:    "已登记",
	NoFace:  "这台手机没有录入面容或指纹，不能登记。这件事请在 Mac 上同意，别的请示照常在手机上点。",
	MacOld:  "Mac 上的式神还不能登记手机。先更新它，或者直接在 Mac 上同意。",
	Row:     "在手机上同意高风险的事",
	On:      "已登记，每次都要刷脸或按指纹。要收回，在 Mac 的「设置 > 设备和备份」里点。",
	Off:     "刷脸或按指纹同意登录网站、删数据、花钱、给权限和密钥、发生产。先登记这台手机，在 Mac 上核对一次。",
	Work:    "同意这件事？",
	Yes:     "同意",
	Week:    "7 天内，这个项目的会话登别的网站也不用问，新网站第一次登会写进日报。跟钱或密码有关的网站除外。随时能收回。",
	Agree:   named("同意「%s」的请示"),
	NotYou:  "没有确认是你本人，所以没有同意。请再点一次。",
	Asks:    named("让「%s」替你同意？"),
	AsksSub: named("「%s」上也是这串码才点「允许」。不是你正在登记，就点「取消」。允许以后，在那台手机上刷脸或按指纹，就能同意会话登录网站和高风险的事。随时能收回。"),
	Same:    "两边的码要一样",
	Can:     "能同意高风险的事",
	Back:    "不再让它同意",
	By:      named("在「%s」上同意"),
	Prove:   func(phone string) string { return "让手机「" + short(phone) + "」替你同意高风险的事" },
}

var sealEn = Seal{
	Title:   "Register this phone first",
	Sub:     "Once registered, your face or fingerprint lets sessions sign in to websites. Deleting, spending, giving access or keys, and going live then need it too, on all your phones. Tap Register, open Shikigami on the Mac, and compare the code. You do this once. Other requests work here as before, and you can always agree on the Mac.",
	Offer:   "Register this phone to agree with your face",
	Start:   "Register",
	Later:   "Not now",
	Code:    "Compare this code on the Mac",
	CodeSub: "Open Shikigami on the Mac, and choose Allow only if it shows the same code. Then confirm with Touch ID or the password of the Mac, which also works over a remote screen. The code is valid for 10 minutes.",
	No:      "Not registered. It was not allowed on the Mac, or 10 minutes went by. You can tap Register again.",
	Done:    "Registered",
	NoFace:  "No face or fingerprint is set up on this phone, so it cannot be registered. Agree to this on the Mac. Other requests work here as before.",
	MacOld:  "Shikigami on the Mac cannot register phones yet. Update it, or agree on the Mac.",
	Row:     "Agree to high-risk work on this phone",
	On:      "Registered. Each yes takes your face or fingerprint. To take this back, open Settings > Devices and backup on the Mac.",
	Off:     "Your face or fingerprint for website sign-ins, deleting, spending, access and keys, going live. Register this phone first, with one check on the Mac.",
	Work:    "Agree to this?",
	Yes:     "Agree",
	Week:    "For 7 days, sessions in this project can sign in to other sites too without asking. The first time at a new site is in the daily report. Sites with money or passwords are left out. You can take it back at any time.",
	Agree:   named("Agree to the request of “%s”"),
	NotYou:  "Not agreed: it was not confirmed that it is you. Try again.",
	Asks:    named("Let “%s” agree for you?"),
	AsksSub: named("Choose Allow only if “%s” shows the same code. If you are not registering a phone right now, choose Cancel. Once allowed, your face or fingerprint on that phone agrees to website sign-ins and high-risk work of sessions. You can take it back at any time."),
	Same:    "Both codes have to be the same",
	Can:     "Can agree to high-risk work",
	Back:    "No longer let it agree",
	By:      named("Agreed on “%s”"),
	Prove: func(phone string) string {
		return "let the phone “" + short(phone) + "” agree to high-risk work for you"
	},
}

var sealJa = Seal{
	Title:   "先にこのスマホを登録してください",
	Sub:     "登録すると、顔か指紋でセッションのサイトへのログインを承認できます。データの削除、支払い、権限や鍵の付与、本番への反映も、すべてのスマホで同じ確認が必要になります。「登録」を押し、Mac で式神を開いて同じコードか確かめてください。1 回だけで済みます。ほかの依頼はこれまでどおりスマホで答えられ、Mac ではいつでも承認できます。",
	Offer:   "このスマホを登録して、顔で承認",
	Start:   "登録",
	Later:   "あとで",
	Code:    "Mac でこのコードを確かめてください",
	CodeSub: "Mac の式神を開き、同じコードのときだけ「許可」を押し、Touch ID か Mac のパスワードで確認してください。画面共有で離れた場所からでもできます。10 分間有効です。",
	No:      "登録できませんでした。Mac で許可されなかったか、10 分を過ぎました。もう一度「登録」を押せます。",
	Done:    "登録しました",
	NoFace:  "このスマホには顔も指紋も登録されていないため、登録できません。この件は Mac で承認してください。ほかの依頼はこれまでどおり答えられます。",
	MacOld:  "Mac の式神はまだスマホを登録できません。更新するか、Mac で承認してください。",
	Row:     "高リスクの作業をスマホで承認",
	On:      "登録済みです。毎回、顔か指紋で確認します。取り消すには Mac の「設定 > デバイスとバックアップ」を開いてください。",
	Off:     "サイトへのログイン、データの削除、支払い、権限と鍵、本番への反映。先にこのスマホを登録し、Mac で 1 回確認します。",
	Work:    "この件を承認しますか？",
	Yes:     "承認",
	Week:    "7 日間、このプロジェクトのセッションはほかのサイトにも確認なしでログインできます。新しいサイトへの初回は日報に載ります。お金やパスワードに関わるサイトは除きます。いつでも取り消せます。",
	Agree:   named("「%s」の依頼を承認"),
	NotYou:  "本人と確認できなかったため、承認していません。もう一度お試しください。",
	Asks:    named("「%s」での承認を許可しますか？"),
	AsksSub: named("「%s」にも同じコードが出ているときだけ「許可」を押してください。いま登録中でなければ「キャンセル」を押してください。許可すると、そのスマホの顔か指紋で、サイトへのログインや高リスクの作業を承認できます。いつでも取り消せます。"),
	Same:    "両方のコードが同じであること",
	Can:     "高リスクの作業を承認できます",
	Back:    "承認を許可しない",
	By:      named("「%s」で承認"),
	Prove: func(phone string) string {
		return "スマホ「" + short(phone) + "」での高リスクの作業の承認を許可"
	},
}

var sealEs = Seal{
	Title:   "Primero registra este móvil",
	Sub:     "Una vez registrado, tu cara o tu huella deja que las sesiones entren en sitios. Borrar datos, gastar, dar acceso o claves y publicar en producción también la pedirán, en todos tus móviles. Toca Registrar, abre Shikigami en el Mac y compara el código. Se hace una sola vez. Las demás peticiones siguen igual aquí, y en el Mac siempre puedes aceptar.",
	Offer:   "Registrar este móvil para aceptar con la cara",
	Start:   "Registrar",
	Later:   "Ahora no",
	Code:    "Compara este código en el Mac",
	CodeSub: "Abre Shikigami en el Mac y elige Permitir solo si muestra el mismo código. Luego confirma con Touch ID o la contraseña del Mac, también desde una pantalla remota. Vale 10 minutos.",
	No:      "No se ha registrado. No se permitió en el Mac o pasaron 10 minutos. Puedes tocar Registrar otra vez.",
	Done:    "Registrado",
	NoFace:  "Este móvil no tiene cara ni huella configurada, así que no se puede registrar. Acepta esto en el Mac. Las demás peticiones siguen igual aquí.",
	MacOld:  "Shikigami en el Mac aún no puede registrar móviles. Actualízalo o acepta en el Mac.",
	Row:     "Aceptar tareas de alto riesgo en este móvil",
	On:      "Registrado. Cada vez pide tu cara o tu huella. Para retirarlo, abre Ajustes > Dispositivos y copias en el Mac.",
	Off:     "Inicios de sesión, borrar datos, gastar, accesos y claves, producción. Primero registra este móvil, con una comprobación en el Mac.",
	Work:    "¿Aceptas esto?",
	Yes:     "Aceptar",
	Week:    "Durante 7 días, las sesiones de este proyecto pueden entrar también en otros sitios sin preguntar. La primera vez en un sitio nuevo sale en el informe diario. Quedan fuera los sitios con dinero o contraseñas. Puedes retirarlo cuando quieras.",
	Agree:   named("Aceptar la petición de «%s»"),
	NotYou:  "No se ha aceptado: no se confirmó que eres tú. Inténtalo de nuevo.",
	Asks:    named("¿Dejar que «%s» acepte por ti?"),
	AsksSub: named("Elige Permitir solo si «%s» muestra el mismo código. Si no estás registrando un móvil ahora, elige Cancelar. Después, tu cara o tu huella en ese móvil acepta inicios de sesión y tareas de alto riesgo de las sesiones. Puedes retirarlo cuando quieras."),
	Same:    "Los dos códigos deben ser iguales",
	Can:     "Puede aceptar tareas de alto riesgo",
	Back:    "No dejar que acepte",
	By:      named("Aceptado en «%s»"),
	Prove: func(phone string) string {
		return "dejar que el móvil «" + short(phone) + "» acepte por ti tareas de alto riesgo"
	},
}
