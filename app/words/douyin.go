package words

import (
	"fmt"
	"time"
)

// Site is what the page of the accounts on a site says.
type Site struct {
	// Offer: many who read this language may have an account there. Others do
	// not hear of it unless they look for it.
	Offer                                                         bool
	Name, See, Add                                                string
	Covers                                                        func(on, open int) string
	None, NoneSub, NoTool, GetTool, ServiceOff, Paused            string
	Pick, PickSub, NoBrowsers, NotAllowed, Refresh                string
	Connected, NotConnected, NoExtension, Connect, GetExtension   string
	SignIn, SigningInSub, SignedIn, Checking                      string
	Used, SigningIn, Number, InChrome, Seen, Stopped, On, NotSent func(string) string
	Accounts, AccountsSub, LoginGood, Never, More                 string
	Look, Looking, OpenSite, Remove                               string
	Wait, Open                                                    func(n int) string
	Next                                                          func(time.Time) string
	Comments, CommentsSub, NoComments, Picture, Drafting, Write   string
	Send, Skip, Visit, TooLong, Sending, Sent, Unsure, GotIt      string
	NoDraft, Troubles                                             map[string]string
	// Those who comment.
	Today, Topics               string
	Waiting, Own                func(n int) string
	Fresh, Regular, Back, Quiet func(n int) string
	Topic                       func(text string, n int) string
	Reason                      func(reason string, n int) string
	Watches                     map[string]string
}

// Because says why something came to nothing.
func (x Site) Because(trouble string) string {
	if s := x.Troubles[trouble]; s != "" {
		return s
	}
	return x.Troubles["page"]
}

// some says nothing of an empty one.
func some(format string) func(string) string {
	return func(x string) string {
		if x == "" {
			return ""
		}
		return fmt.Sprintf(format, x)
	}
}

var douyinZh = Site{
	Offer: true,
	Today: "今天", Topics: "大家在说",
	Waiting: func(n int) string { return fmt.Sprintf("%d 条没回", n) }, Own: func(n int) string { return fmt.Sprintf("%d 条值得你亲自回", n) },
	Fresh: func(n int) string { return fmt.Sprintf("这周新来 %d 人", n) }, Regular: func(n int) string { return fmt.Sprintf("常来 %d 人", n) },
	Back: func(n int) string { return fmt.Sprintf("%d 人隔了很久又来了", n) }, Quiet: func(n int) string { return fmt.Sprintf("%d 个常来的人很久没来", n) },
	Topic: func(text string, n int) string { return fmt.Sprintf("%s（%d 人）", text, n) },
	Reason: func(reason string, n int) string {
		if reason == "back" {
			return fmt.Sprintf("隔了很久又来，评论过 %d 次", n)
		}
		return fmt.Sprintf("常来，评论过 %d 次", n)
	},
	Watches: map[string]string{"distress": "可能需要帮助", "double": "和你同名，当心冒充", "abuse": "骂人", "ad": "像广告"},
	Name:    "抖音", See: "去看看", Add: "添加账号",
	Covers: func(on, open int) string {
		if on == 0 && open == 0 {
			return "还没有接管账号"
		}
		return fmt.Sprintf("接管了 %d 个账号，%d 条评论没处理", on, open)
	},
	None: "还没有抖音账号", NoneSub: "添加以后，作品下的新评论会列在这里，回复先拟好。\n你看过、点了发送才会发出去。",
	NoTool: "要先装 chrome-use，式神靠它打开你的 Chrome。装好以后回到这里。", GetTool: "去安装",
	ServiceOff: "值班没有在运行。现在打开接管也不会生效：不会自动看评论，也不会拟回复。", Paused: "已全部暂停，不看评论，也不发回复。",
	Pick: "选一个 Chrome 用户", PickSub: "一个 Chrome 用户对应一个抖音号。有几个抖音号，就在几个 Chrome 用户里分别登录。",
	NoBrowsers: "没有找到 Chrome 用户。先打开一次 Google Chrome，再点刷新。", NotAllowed: "没读到 Chrome 的用户。如果弹出「想访问其他 App 的数据」，点「允许」，再点刷新。还不行，就到「系统设置 › 隐私与安全性」里允许 ChromeUse 和式神。", Refresh: "刷新",
	Connected: "可以登录", NotConnected: "没连上。点「连接」会打开这个 Chrome 用户的窗口", NoExtension: "还没装 chrome-use 扩展。点「装扩展」，在打开的页面里添加，再回来刷新",
	Connect: "连接", GetExtension: "装扩展", SignIn: "登录抖音",
	SigningIn: named("在 Chrome 用户「%s」里登录抖音"), SigningInSub: "抖音创作者中心已经在 Chrome 里打开。用抖音 App 扫码，登录好了回来点下面的按钮。已经登录过就直接点。密码和验证码只在抖音的页面上填，式神不读。",
	SignedIn: "我登录好了", Checking: "正在认账号…",
	Used: named("已经添加了「%s」"), Number: some("抖音号 %s"), InChrome: some("Chrome 用户 %s"), Seen: func(ago string) string { return ago + "看过" },
	Stopped: named("已停止接管。%s"), On: some("作品：%s"), NotSent: named("没有发出去。%s"),
	Accounts: "账号", AccountsSub: "接管以后大约每半小时看一次，间隔不固定，23 点到 8 点不看。只看最近 20 个作品。", LoginGood: "登录有效", Never: "还没看过评论", More: "还有作品没看完，下次接着看",
	Look: "看新评论", Looking: "正在看…", OpenSite: "打开创作者中心", Remove: "移除…",
	Wait: func(n int) string {
		return fmt.Sprintf("刚看过抖音，再过 %d 分钟才能看下一次。看得太勤，账号可能被限制，几个账号合起来算。", n)
	},
	Open: func(n int) string {
		if n == 0 {
			return "没有要处理的评论"
		}
		return fmt.Sprintf("%d 条评论没处理", n)
	},
	Next:     func(t time.Time) string { return "下次大约 " + since("zh-Hans", t) + " 看" },
	Comments: "评论", CommentsSub: "点了发送才会发，发出去所有人都能看到。私信和评论下面的跟帖这里不看。", NoComments: "没有要处理的评论",
	Picture: "（图片或表情）", Drafting: "正在拟回复…", Write: "写回复",
	Send: "发送", Skip: "不用回", Visit: "打开作品", TooLong: "最多 500 字", Sending: "正在发送，要一两分钟", Sent: "已发出",
	Unsure: "不明：不确定有没有发出去。请打开作品看一眼，式神不会重发。", GotIt: "知道了",
	NoDraft: map[string]string{"quota": "{AI} 额度用完了，没有写", "key": "{AI} 缺 key，没有写。设置里写着缺哪个", "net": "{AI} 连不上它的服务器，没有写。检查网络和代理", "model": "{AI} 现在的模型用不了，没有写", "signin": "{AI} 没有登录，没有写", "start": "{AI} 打不开，没有写", "old": "{AI} 版本太旧，不支持受限运行，请先升级", "care": "这条请你亲自看。式神不替你拟，对方可能需要帮助。", "run": "草稿没写出来，请自己写", "checks": "草稿没通过检查，请自己写", "quiet": "看起来不用回，或者要你来答"},
	Troubles: map[string]string{
		"no_cli": "没找到 chrome-use，请先安装。", "closed": "这个 Chrome 用户没打开，或者扩展没连上。打开它，或者点「连接」。", "open": "chrome-use 打不开抖音的页面，请稍后再试。",
		"signed_out": "抖音没有登录。在这个 Chrome 用户里重新登录，再回来试。", "challenge": "抖音要求验证，或者限制了账号。请自己打开创作者中心处理，先停一段时间。",
		"other_account": "Chrome 里登录的是另一个抖音号。换回原来的账号再试。", "limited": "抖音提示请求太频繁，先停一段时间。", "http": "抖音返回了错误，请稍后再试。",
		"page": "页面和预想的不一样，没有继续。请稍后再试。", "shape": "抖音的页面改版了，要更新式神。", "taken": "这个抖音号，或者这个 Chrome 用户，已经添加过了。",
		"missing": "在作品下面没找到这条评论，可能已经删了。", "changed": "页面上的评论和这里的对不上，没有继续。", "paused": "值班已全部暂停。",
	},
}

var douyinEn = Site{
	Today: "Today", Topics: "What people say",
	Waiting: func(n int) string { return fmt.Sprintf("Not answered: %d", n) }, Own: func(n int) string { return fmt.Sprintf("Worth your own words: %d", n) },
	Fresh: func(n int) string { return fmt.Sprintf("New this week: %d", n) }, Regular: func(n int) string { return fmt.Sprintf("Regulars: %d", n) },
	Back: func(n int) string { return fmt.Sprintf("Back after a long time: %d", n) }, Quiet: func(n int) string { return fmt.Sprintf("Regulars not seen for long: %d", n) },
	Topic: func(text string, n int) string { return fmt.Sprintf("%s (people: %d)", text, n) },
	Reason: func(reason string, n int) string {
		if reason == "back" {
			return fmt.Sprintf("Back after a long time, comments: %d", n)
		}
		return fmt.Sprintf("Comes often, comments: %d", n)
	},
	Watches: map[string]string{"distress": "May need help", "double": "Has your name, maybe an impostor", "abuse": "Abuse", "ad": "Looks like an ad"},
	Name:    "Douyin", See: "Open", Add: "Add account",
	Covers: func(on, open int) string {
		if on == 0 && open == 0 {
			return "No account is covered"
		}
		return count(on, "account covered", "accounts covered") + ", " + count(open, "comment waits", "comments wait")
	},
	None: "No Douyin account yet", NoneSub: "New comments on your posts will show up here with a drafted reply.\nNothing goes out until you press Send.",
	NoTool: "Install chrome-use first. Shikigami opens your Chrome with it. Come back here afterwards.", GetTool: "How to install",
	ServiceOff: "On-call is not running, so covering an account has no effect: nobody looks for comments and no replies are drafted.", Paused: "Everything is paused. No comments are read and no replies are sent.",
	Pick: "Choose a Chrome user", PickSub: "One Chrome user holds one Douyin account. For several accounts, sign in with a different Chrome user each.",
	NoBrowsers: "No Chrome user found. Open Google Chrome once, then refresh.", NotAllowed: "Chrome's users could not be read. If macOS asks about access to data from other apps, allow it, then refresh. If that does not help, allow ChromeUse and Shikigami in System Settings › Privacy & Security.", Refresh: "Refresh",
	Connected: "Ready to sign in", NotConnected: "Not connected. Connect opens a window of this Chrome user", NoExtension: "The chrome-use extension is missing. Add it on the page that opens, then refresh here",
	Connect: "Connect", GetExtension: "Get extension", SignIn: "Sign in to Douyin",
	SigningIn: named("Sign in to Douyin in the Chrome user “%s”"), SigningInSub: "Douyin's creator site is open in Chrome. Scan its code with the Douyin app, then come back and press the button below. If you are signed in already, just press it. Passwords and codes stay on Douyin's page; Shikigami does not read them.",
	SignedIn: "I have signed in", Checking: "Looking who it is…",
	Used: named("“%s” is added already"), Number: some("Douyin ID %s"), InChrome: some("Chrome user %s"), Seen: func(ago string) string { return "looked " + ago },
	Stopped: named("No longer covered. %s"), On: some("On: %s"), NotSent: named("Not sent. %s"),
	Accounts: "Accounts", AccountsSub: "Covered accounts are looked at about every half hour, at uneven times and not from 23:00 to 8:00. Only the newest 20 posts are read.", LoginGood: "signed in", Never: "not looked at yet", More: "some posts are left for the next look",
	Look: "Look for comments", Looking: "Looking…", OpenSite: "Open creator site", Remove: "Remove…",
	Wait: func(n int) string {
		return "Douyin was looked at just now. The next look can be in " + count(n, "minute", "minutes") + ". Looking too often can get an account restricted, and all accounts count together."
	},
	Open: func(n int) string {
		if n == 0 {
			return "no comments wait"
		}
		return count(n, "comment waits", "comments wait")
	},
	Next:     func(t time.Time) string { return "Next look around " + since("en", t) },
	Comments: "Comments", CommentsSub: "A reply goes out only when you press Send, and everybody can read it. Private messages and replies below a comment are not shown here.", NoComments: "No comments wait for you",
	Picture: "(a picture or sticker)", Drafting: "Drafting a reply…", Write: "Write a reply",
	Send: "Send", Skip: "No reply", Visit: "Open post", TooLong: "500 characters at most", Sending: "Sending, this takes a minute or two", Sent: "Sent",
	Unsure: "Not known whether it went out. Open the post and look; Shikigami will not send it again.", GotIt: "Got it",
	NoDraft: map[string]string{"quota": "Your {AI} allowance is used up, nothing was written", "key": "{AI} has no key, nothing was written. The settings say which one is missing", "net": "{AI} cannot reach its server, nothing was written. Check the network and the proxy", "model": "{AI} cannot use its current model, nothing was written", "signin": "{AI} is not signed in, nothing was written", "start": "{AI} does not start, nothing was written", "old": "{AI} is too old to run confined, upgrade it first", "care": "Please read this one yourself. Shikigami drafts nothing here: this person may need help.", "run": "No draft came back, please write it yourself", "checks": "The draft failed the checks, please write it yourself", "quiet": "Seems to need no reply, or only you can answer"},
	Troubles: map[string]string{
		"no_cli": "chrome-use was not found. Install it first.", "closed": "This Chrome user is not open, or its extension is not connected. Open it, or press Connect.", "open": "chrome-use could not open Douyin. Try again later.",
		"signed_out": "Nobody is signed in to Douyin. Sign in again in this Chrome user, then try again.", "challenge": "Douyin asks for a verification or has restricted the account. Open the creator site and see to it yourself, and leave this alone for a while.",
		"other_account": "Another Douyin account is signed in there. Switch back to this one, then try again.", "limited": "Douyin says there were too many requests. Leave this alone for a while.", "http": "Douyin answered with an error. Try again later.",
		"page": "The page was not as expected, so it stopped there. Try again later.", "shape": "Douyin changed its pages. Shikigami needs an update.", "taken": "This Douyin account or this Chrome user is added already.",
		"missing": "The comment was not found below the post. It may have been deleted.", "changed": "The comment on the page differs from the one here, so it stopped there.", "paused": "Everything is paused.",
	},
}

var douyinJa = Site{
	Today: "今日", Topics: "話題",
	Waiting: func(n int) string { return fmt.Sprintf("未返信 %d 件", n) }, Own: func(n int) string { return fmt.Sprintf("自分で返したい %d 件", n) },
	Fresh: func(n int) string { return fmt.Sprintf("今週の新しい人 %d 人", n) }, Regular: func(n int) string { return fmt.Sprintf("よく来る人 %d 人", n) },
	Back: func(n int) string { return fmt.Sprintf("久しぶりの人 %d 人", n) }, Quiet: func(n int) string { return fmt.Sprintf("しばらく来ていない常連 %d 人", n) },
	Topic: func(text string, n int) string { return fmt.Sprintf("%s（%d 人から）", text, n) },
	Reason: func(reason string, n int) string {
		if reason == "back" {
			return fmt.Sprintf("久しぶり、コメント %d 回", n)
		}
		return fmt.Sprintf("よく来る人、コメント %d 回", n)
	},
	Watches: map[string]string{"distress": "助けが必要かもしれません", "double": "同じ名前です。なりすましに注意", "abuse": "暴言", "ad": "広告のようです"},
	Name:    "Douyin", See: "見る", Add: "アカウントを追加",
	Covers: func(on, open int) string {
		if on == 0 && open == 0 {
			return "対応中のアカウントはありません"
		}
		return fmt.Sprintf("%d アカウントに対応中、未対応のコメント %d 件", on, open)
	},
	None: "Douyin のアカウントはまだありません", NoneSub: "追加すると、作品への新しいコメントが返信の下書きと一緒にここに並びます。\n「送信」を押すまで何も送られません。",
	NoTool: "先に chrome-use を入れてください。式神はこれを使って Chrome を開きます。入れたらここに戻ってください。", GetTool: "入れ方を見る",
	ServiceOff: "当番が動いていないため、対応をオンにしても効きません。コメントの確認も返信の下書きも行われません。", Paused: "すべて一時停止中です。コメントの確認も返信の送信もしません。",
	Pick: "Chrome ユーザーを選ぶ", PickSub: "1 つの Chrome ユーザーに 1 つの Douyin アカウントです。複数あるときは、別々の Chrome ユーザーでログインしてください。",
	NoBrowsers: "Chrome ユーザーが見つかりません。Google Chrome を一度開いてから更新してください。", NotAllowed: "Chrome ユーザーを読み取れませんでした。ほかの App のデータへのアクセスを求められたら「許可」を押し、更新してください。それでも出ないときは「システム設定 › プライバシーとセキュリティ」で ChromeUse と式神を許可してください。", Refresh: "更新",
	Connected: "ログインできます", NotConnected: "接続されていません。「接続」を押すとこの Chrome ユーザーのウインドウが開きます", NoExtension: "chrome-use の拡張機能がありません。開いたページで追加してから、ここで更新してください",
	Connect: "接続", GetExtension: "拡張機能を入れる", SignIn: "Douyin にログイン",
	SigningIn: named("Chrome ユーザー「%s」で Douyin にログイン"), SigningInSub: "Douyin のクリエイターページを Chrome で開きました。Douyin アプリでコードを読み取り、ログインしたら下のボタンを押してください。ログイン済みならそのまま押せます。パスワードや確認コードは Douyin のページだけで入力し、式神は読み取りません。",
	SignedIn: "ログインしました", Checking: "アカウントを確認中…",
	Used: named("「%s」を追加済み"), Number: some("Douyin ID %s"), InChrome: some("Chrome ユーザー %s"), Seen: func(ago string) string { return ago + "に確認" },
	Stopped: named("対応を止めました。%s"), On: some("作品「%s」"), NotSent: named("送信していません。%s"),
	Accounts: "アカウント", AccountsSub: "対応中は約 30 分ごとに、間隔をずらして確認します。23 時から 8 時までは確認しません。対象は新しい 20 作品です。", LoginGood: "ログイン中", Never: "まだ確認していません", More: "残りの作品は次回確認します",
	Look: "新しいコメントを見る", Looking: "確認中…", OpenSite: "クリエイターページを開く", Remove: "削除…",
	Wait: func(n int) string {
		return fmt.Sprintf("Douyin を確認したばかりです。次に確認できるのは %d 分後です。頻繁に見るとアカウントが制限されることがあり、全アカウントの合計で数えます。", n)
	},
	Open: func(n int) string {
		if n == 0 {
			return "未対応のコメントなし"
		}
		return fmt.Sprintf("未対応のコメント %d 件", n)
	},
	Next:     func(t time.Time) string { return "次は " + since("ja", t) + " ごろ" },
	Comments: "コメント", CommentsSub: "「送信」を押したときだけ送られ、誰でも読めます。ダイレクトメッセージとコメントへの返信はここには出ません。", NoComments: "対応待ちのコメントはありません",
	Picture: "（画像またはスタンプ）", Drafting: "返信を下書き中…", Write: "返信を書く",
	Send: "送信", Skip: "返信しない", Visit: "作品を開く", TooLong: "500 文字までです", Sending: "送信中です。1、2 分かかります", Sent: "送信済み",
	Unsure: "送信できたか分かりません。作品を開いて確かめてください。式神が送り直すことはありません。", GotIt: "了解",
	NoDraft: map[string]string{"quota": "{AI} の利用枠を使い切ったため、作成していません", "key": "{AI} のキーがないため、作成していません。足りないものは設定で確認できます", "net": "{AI} がサーバーに接続できないため、作成していません。ネットワークとプロキシを確認してください", "model": "{AI} の今のモデルが使えないため、作成していません", "signin": "{AI} にログインしていないため、作成していません", "start": "{AI} を起動できないため、作成していません", "old": "{AI} が古く、制限付きで実行できません。先に更新してください", "care": "これはご自身で読んでください。助けが必要な人かもしれないので、式神は下書きしません。", "run": "下書きができませんでした。自分で書いてください", "checks": "下書きが確認を通りませんでした。自分で書いてください", "quiet": "返信は不要か、本人しか答えられない内容のようです"},
	Troubles: map[string]string{
		"no_cli": "chrome-use が見つかりません。先に入れてください。", "closed": "この Chrome ユーザーが開いていないか、拡張機能が接続されていません。開くか、「接続」を押してください。", "open": "chrome-use が Douyin のページを開けませんでした。後でもう一度試してください。",
		"signed_out": "Douyin にログインしていません。この Chrome ユーザーでログインし直してから試してください。", "challenge": "Douyin が確認を求めているか、アカウントが制限されています。自分でクリエイターページを開いて対応し、しばらく使わないでください。",
		"other_account": "別の Douyin アカウントでログインしています。元のアカウントに戻してから試してください。", "limited": "リクエストが多すぎると返されました。しばらく使わないでください。", "http": "Douyin がエラーを返しました。後でもう一度試してください。",
		"page": "ページが想定と違ったため、そこで止めました。後でもう一度試してください。", "shape": "Douyin のページが変わりました。式神の更新が必要です。", "taken": "この Douyin アカウントか Chrome ユーザーは追加済みです。",
		"missing": "作品の下にこのコメントが見つかりません。削除されたのかもしれません。", "changed": "ページのコメントがここの内容と違うため、そこで止めました。", "paused": "すべて一時停止中です。",
	},
}

var douyinEs = Site{
	Today: "Hoy", Topics: "De qué hablan",
	Waiting: func(n int) string { return fmt.Sprintf("Sin responder: %d", n) }, Own: func(n int) string { return fmt.Sprintf("Merecen tu propia respuesta: %d", n) },
	Fresh: func(n int) string { return fmt.Sprintf("Nuevos esta semana: %d", n) }, Regular: func(n int) string { return fmt.Sprintf("Habituales: %d", n) },
	Back: func(n int) string { return fmt.Sprintf("Han vuelto tras mucho tiempo: %d", n) }, Quiet: func(n int) string { return fmt.Sprintf("Habituales que hace mucho no vienen: %d", n) },
	Topic: func(text string, n int) string { return fmt.Sprintf("%s (personas: %d)", text, n) },
	Reason: func(reason string, n int) string {
		if reason == "back" {
			return fmt.Sprintf("Vuelve tras mucho tiempo, comentarios: %d", n)
		}
		return fmt.Sprintf("Viene a menudo, comentarios: %d", n)
	},
	Watches: map[string]string{"distress": "Puede necesitar ayuda", "double": "Lleva tu nombre, quizá un impostor", "abuse": "Insultos", "ad": "Parece publicidad"},
	Name:    "Douyin", See: "Ver", Add: "Añadir cuenta",
	Covers: func(on, open int) string {
		if on == 0 && open == 0 {
			return "Ninguna cuenta cubierta"
		}
		return count(on, "cuenta cubierta", "cuentas cubiertas") + ", " + count(open, "comentario pendiente", "comentarios pendientes")
	},
	None: "Aún no hay cuentas de Douyin", NoneSub: "Los comentarios nuevos en tus publicaciones aparecerán aquí con una respuesta en borrador.\nNada se envía hasta que pulses Enviar.",
	NoTool: "Instala antes chrome-use: Shikigami abre tu Chrome con él. Después vuelve aquí.", GetTool: "Cómo instalarlo",
	ServiceOff: "La guardia no está en marcha, así que cubrir una cuenta no tiene efecto: nadie mira los comentarios ni prepara respuestas.", Paused: "Todo está en pausa. No se leen comentarios ni se envían respuestas.",
	Pick: "Elige un usuario de Chrome", PickSub: "Cada usuario de Chrome tiene una cuenta de Douyin. Para varias cuentas, inicia sesión en usuarios de Chrome distintos.",
	NoBrowsers: "No se encontró ningún usuario de Chrome. Abre Google Chrome una vez y actualiza.", NotAllowed: "No se pudieron leer los usuarios de Chrome. Si macOS pregunta por el acceso a datos de otras apps, permítelo y actualiza. Si no basta, permite ChromeUse y Shikigami en Ajustes del Sistema › Privacidad y seguridad.", Refresh: "Actualizar",
	Connected: "Listo para iniciar sesión", NotConnected: "Sin conexión. Conectar abre una ventana de este usuario de Chrome", NoExtension: "Falta la extensión de chrome-use. Añádela en la página que se abre y actualiza aquí",
	Connect: "Conectar", GetExtension: "Añadir extensión", SignIn: "Entrar en Douyin",
	SigningIn: named("Entra en Douyin con el usuario de Chrome «%s»"), SigningInSub: "El sitio de creadores de Douyin está abierto en Chrome. Escanea el código con la app de Douyin, vuelve y pulsa el botón de abajo. Si ya habías entrado, púlsalo sin más. Las contraseñas y los códigos se quedan en la página de Douyin; Shikigami no los lee.",
	SignedIn: "Ya he entrado", Checking: "Comprobando la cuenta…",
	Used: named("«%s» ya está añadida"), Number: some("ID de Douyin %s"), InChrome: some("Usuario de Chrome %s"), Seen: func(ago string) string { return "revisada " + ago },
	Stopped: named("Ya no se cubre. %s"), On: some("En: %s"), NotSent: named("No se envió. %s"),
	Accounts: "Cuentas", AccountsSub: "Las cuentas cubiertas se revisan más o menos cada media hora, a intervalos irregulares y nunca de 23:00 a 8:00. Solo se leen las 20 publicaciones más recientes.", LoginGood: "sesión iniciada", Never: "sin revisar aún", More: "quedan publicaciones para la próxima vez",
	Look: "Buscar comentarios", Looking: "Buscando…", OpenSite: "Abrir sitio de creadores", Remove: "Quitar…",
	Wait: func(n int) string {
		return "Douyin se acaba de revisar. Se podrá volver a mirar en " + count(n, "minuto", "minutos") + ". Mirar demasiado puede hacer que restrinjan una cuenta, y todas cuentan juntas."
	},
	Open: func(n int) string {
		if n == 0 {
			return "sin comentarios pendientes"
		}
		return count(n, "comentario pendiente", "comentarios pendientes")
	},
	Next:     func(t time.Time) string { return "Próxima revisión hacia " + since("es", t) },
	Comments: "Comentarios", CommentsSub: "Una respuesta solo sale cuando pulsas Enviar, y cualquiera puede leerla. Aquí no se muestran los mensajes privados ni las respuestas a un comentario.", NoComments: "No hay comentarios pendientes",
	Picture: "(una imagen o pegatina)", Drafting: "Preparando una respuesta…", Write: "Escribe una respuesta",
	Send: "Enviar", Skip: "No responder", Visit: "Abrir publicación", TooLong: "500 caracteres como máximo", Sending: "Enviando, tarda un minuto o dos", Sent: "Enviada",
	Unsure: "No se sabe si salió. Abre la publicación y compruébalo; Shikigami no la enviará otra vez.", GotIt: "Entendido",
	NoDraft: map[string]string{"quota": "Se agotó tu cuota de {AI}, no se escribió nada", "key": "A {AI} le falta la clave, no se escribió nada. Los ajustes dicen cuál", "net": "{AI} no llega a su servidor, no se escribió nada. Revisa la red y el proxy", "model": "{AI} no puede usar su modelo actual, no se escribió nada", "signin": "{AI} no tiene la sesión iniciada, no se escribió nada", "start": "{AI} no arranca, no se escribió nada", "old": "{AI} es demasiado antiguo para ejecutarse restringido, actualízalo primero", "care": "Lee este tú mismo. Shikigami no propone respuesta: puede que esta persona necesite ayuda.", "run": "No llegó ningún borrador; escríbela tú", "checks": "El borrador no pasó las comprobaciones; escríbela tú", "quiet": "Parece que no necesita respuesta, o solo tú puedes darla"},
	Troubles: map[string]string{
		"no_cli": "No se encontró chrome-use. Instálalo primero.", "closed": "Este usuario de Chrome no está abierto o su extensión no está conectada. Ábrelo o pulsa Conectar.", "open": "chrome-use no pudo abrir Douyin. Prueba más tarde.",
		"signed_out": "No hay ninguna sesión de Douyin. Vuelve a entrar con este usuario de Chrome y prueba otra vez.", "challenge": "Douyin pide una verificación o ha restringido la cuenta. Abre tú el sitio de creadores y no uses esto durante un tiempo.",
		"other_account": "Hay otra cuenta de Douyin con la sesión iniciada. Vuelve a esta y prueba otra vez.", "limited": "Douyin dice que hubo demasiadas peticiones. No uses esto durante un tiempo.", "http": "Douyin respondió con un error. Prueba más tarde.",
		"page": "La página no era como se esperaba y se detuvo ahí. Prueba más tarde.", "shape": "Douyin cambió sus páginas. Hay que actualizar Shikigami.", "taken": "Esta cuenta de Douyin o este usuario de Chrome ya está añadido.",
		"missing": "No se encontró el comentario en la publicación. Quizá lo borraron.", "changed": "El comentario de la página no coincide con el de aquí y se detuvo ahí.", "paused": "Todo está en pausa.",
	},
}
