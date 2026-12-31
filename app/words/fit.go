package words

// Fit is about what is connected, and what shows because of it. The title of
// the place is Apps.Title.
type Fit struct {
	// First stands on the overview while nothing is connected.
	First, FirstSub, Go string
	// Lead is above all that can be connected.
	Lead string
	// Mail, Calendar, Notes and Douyin say what connecting one adds.
	Mail, Calendar, Notes, Douyin string
	// Away and Back put the page of one away.
	Away, Back string
	// Hidden is said where the chats are read, of apps that are left out.
	Hidden string
}

var fitZh = Fit{
	First: "先连一个", FirstSub: "聊天软件、邮件或日历，连你在用的就行。连上什么，这里就多出什么。", Go: "去连接",
	Lead:     "连上什么，侧栏和设置里就多出什么。断开就收起来，记下的还在。",
	Mail:     "没有连接。连上后多出「邮件」和「待办」：AI 替你过一遍收件箱，找出要回的和要办的",
	Calendar: "打开后，「日程」里能看到 Mac 日历的安排。只在这台 Mac 上读，不给 AI，也不传到手机",
	Notes:    "没有开始用。换个会话，AI 也记得你说过的事。笔记只存在这台电脑，不用注册",
	Douyin:   "没有连接。连上后，作品下的新评论列在「抖音」页，回复先拟好，你点了才发",
	Away:     "从侧栏收起", Back: "放回侧栏",
	Hidden: "不在人脉里显示的软件，在「设置 > 连接」里重新显示",
}

var fitEn = Fit{
	First: "Connect one first", FirstSub: "A chat app, your mail or your calendar: just what you use. What you connect then shows up here.", Go: "Connect",
	Lead:     "The sidebar and the settings show what you connect here. Disconnected, it goes away, and what was noted is kept.",
	Mail:     "Not connected. Adds Mail and To-dos: an AI goes through your inbox and finds what needs an answer or has to be done",
	Calendar: "Shows them on the Dates page. Read on this Mac only. No AI and no phone gets it",
	Notes:    "Not in use. With it, an AI remembers what you said in another session too. The notes stay on this computer, and no account is needed",
	Douyin:   "Not connected. New comments on your videos are then listed on their own page with drafted replies, which you send",
	Away:     "Take out of the sidebar", Back: "Put back in the sidebar",
	Hidden: "Apps hidden from People are shown again in Settings > Connections",
}

var fitJa = Fit{
	First: "まず 1 つ接続しましょう", FirstSub: "チャットアプリ、メール、カレンダーのうち、使っているものだけで大丈夫です。接続したものがここに増えます。", Go: "接続する",
	Lead:     "接続したものだけが、サイドバーと設定に表示されます。切断すると表示が消えますが、記録は残ります。",
	Mail:     "未接続です。接続すると「メール」と「やること」が増えます。AI が受信箱を確認し、返信や対応が必要なものを見つけます",
	Calendar: "「予定」のページに表示します。この Mac の中だけで読み、AI にもスマホにも渡しません",
	Notes:    "まだ使っていません。別のセッションでも、AI があなたの話したことを覚えています。メモはこのパソコンだけに保存され、登録は不要です",
	Douyin:   "未接続です。接続すると、動画への新しいコメントが専用のページに並び、返信の下書きができます。送信はあなたが押したときだけです",
	Away:     "サイドバーから外す", Back: "サイドバーに戻す",
	Hidden: "人脈に表示していないアプリは「設定 > 接続」でまた表示できます",
}

var fitEs = Fit{
	First: "Conecta algo primero", FirstSub: "Una app de chat, tu correo o tu calendario: solo lo que uses. Lo que conectes aparecerá aquí.", Go: "Conectar",
	Lead:     "La barra lateral y los ajustes muestran lo que conectas aquí. Al desconectarlo desaparece, y lo anotado se conserva.",
	Mail:     "Sin conectar. Añade Correo y Tareas: una IA repasa tu bandeja y encuentra lo que hay que contestar o hacer",
	Calendar: "Salen en la página Fechas. Se lee solo en este Mac y no lo recibe ninguna IA ni el móvil",
	Notes:    "Sin usar. Con ellas, la IA recuerda lo que dijiste también en otra sesión. Las notas se quedan en este ordenador y no hace falta cuenta",
	Douyin:   "Sin conectar. Los comentarios nuevos en tus vídeos salen en su propia página con respuestas en borrador, que envías tú",
	Away:     "Quitar de la barra lateral", Back: "Volver a la barra lateral",
	Hidden: "Las apps ocultas en Personas se muestran de nuevo en Ajustes > Conexiones",
}
