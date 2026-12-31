package words

// Aloud is talking with the assistant on an iPhone.
type Aloud struct {
	Start, End, Close, Change, Settings string
	// What goes on, above the field.
	Opening, Hearing, Pausing, Waiting, Reading, Fixing string
	// OnScreen is read after what needs a yes, and Tap is the answer to a yes
	// that was only said.
	OnScreen, Tap string
	// Resume asks before on-call goes on, when that was only said.
	Resume Question
	// Nods are said by turns when an answer takes a while.
	Nods []string
	// Stop ends a sentence that is read, and Gap is between two.
	Stop, Gap string
	// Before the sound goes to Apple, and before a language is loaded.
	AppleTitle, AppleSub, AppleYes           string
	FetchTitle, FetchSub, FetchYes, Fetching string
	// Over is why it ended, or did not begin.
	Over map[string]string
	// The settings. HowIs is by view.Hearing, and Quality by view.Speaker.
	Section, Voice, VoiceSub, Best, Try, Sample, How string
	HowIs, Quality                                   map[string]string
}

var aloudZh = Aloud{
	Start: "说话", End: "结束说话", Close: "收起", Change: "改一下", Settings: "去打开",
	Opening: "正在打开话筒…", Hearing: "在听，直接说", Pausing: "说完停一下就发", Waiting: "在办了，可以接着说", Reading: "在读回答，你一开口就停", Fixing: "先不听了。改好点发送",
	OnScreen: "要做的话，在屏幕上点", Tap: "这一步光说不算，要在屏幕上点", Nods: []string{"我看下", "稍等，我查一下", "我看看", "马上，在查了"}, Resume: Question{Title: fixed("恢复值班？"), Body: body("接管着的聊天会重新用你的账号自动回复。"), Yes: "恢复"}, Stop: "。", Gap: "",
	AppleTitle: "这个语言要联网识别", AppleSub: "这台 iPhone 自己识别不了。同意的话，你说的声音会发给 Apple 转成文字。式神不录音，也不存声音。随时能在设置里关掉。", AppleYes: "同意，开始说",
	FetchTitle: "先下载一次语音识别", FetchSub: "从 Apple 下载，只要一次。以后就在这台 iPhone 上识别，声音不会发出去。", FetchYes: "下载", Fetching: "正在下载语音识别…",
	Over: map[string]string{
		"denied": "没有麦克风权限，听不到你说话", "speech": "没有语音识别权限，听不懂你说的", "call": "被来电或别的声音打断了。点话筒接着说", "headset": "耳机断开了，先停下，免得外放", "net": "没有网络，听不了。可以先打字",
		"far": "连不上 Mac，说了也发不过去", "quiet": "两分钟没听到你说话，先停下了", "away": "离开 App 就不听了。点话筒接着说", "failed": "话筒没打开，可能别的 App 正在用", "ears": "语音识别没有启动。再点一次话筒试试，打字照样能用", "load": "没有下载下来。检查网络再试",
		"none": "这台 iPhone 识别不了这个语言，打字照样能用", "old": "先更新 Mac 上的式神，才能在这里说话",
	},
	Section: "跟助手说话", Voice: "读回答的声音", VoiceSub: "更自然的声音，在 iPhone「设置 > 辅助功能」的朗读里下载", Best: "自动，用最好听的", Try: "试听", Sample: "有三个人在等你回复。", How: "识别你说的话",
	HowIs:   map[string]string{"phone": "在这台 iPhone 上识别，声音不会发出去", "fetch": "第一次用时从 Apple 下载，之后在这台 iPhone 上识别", "apple": "这个语言要联网，声音会发给 Apple", "none": "这台 iPhone 识别不了这个语言"},
	Quality: map[string]string{"premium": "高级", "enhanced": "增强"},
}

var aloudEn = Aloud{
	Start: "Talk", End: "Stop talking", Close: "Close", Change: "Change", Settings: "Turn on",
	Opening: "Opening the microphone…", Hearing: "Listening, just talk", Pausing: "Pause, and it is sent", Waiting: "Working on it. You can go on talking", Reading: "Reading the answer. Talk and it stops", Fixing: "Not listening. Correct it, then press Send",
	OnScreen: "To do it, tap on the screen", Tap: "Saying it is not enough for this. Tap it on the screen", Nods: []string{"Let me look", "One moment, I am checking", "Let me see", "Looking it up now"}, Resume: Question{Title: fixed("Resume on-call?"), Body: body("The chats that are covered get answers from your account again."), Yes: "Resume"}, Stop: ".", Gap: " ",
	AppleTitle: "This language needs the internet", AppleSub: "This iPhone cannot understand it by itself. If you agree, the sound of your voice goes to Apple and comes back as text. Shikigami records and keeps no sound. You can turn this off in the settings.", AppleYes: "Agree and talk",
	FetchTitle: "Load speech recognition once", FetchSub: "It comes from Apple, one time. From then on this iPhone understands you by itself, and no sound leaves it.", FetchYes: "Load", Fetching: "Loading speech recognition…",
	Over: map[string]string{
		"denied": "Without the microphone it cannot hear you", "speech": "Without speech recognition it cannot understand you", "call": "A call or another sound came in between. Tap the microphone to go on", "headset": "The headphones are gone, so it stopped before reading out loud", "net": "No internet, so it cannot understand you. You can type",
		"far": "The Mac cannot be reached, so nothing you say gets there", "quiet": "Nothing was heard for two minutes, so it stopped", "away": "It does not listen outside of the app. Tap the microphone to go on", "failed": "The microphone did not open. Another app may be using it", "ears": "Speech recognition did not start. Tap the microphone to try again, or type", "load": "It could not be loaded. Check the network and try again",
		"none": "This iPhone does not understand this language. Typing works as before", "old": "Update Shikigami on the Mac first, then you can talk here",
	},
	Section: "Talking with the assistant", Voice: "Voice for answers", VoiceSub: "More natural voices can be loaded in the iPhone's Settings > Accessibility, where it reads aloud", Best: "Automatic, the best one", Try: "Try", Sample: "Three people are waiting for your reply.", How: "Understanding you",
	HowIs:   map[string]string{"phone": "Done on this iPhone. No sound leaves it", "fetch": "Loaded from Apple on first use, then done on this iPhone", "apple": "This language needs the internet. The sound goes to Apple", "none": "This iPhone does not understand this language"},
	Quality: map[string]string{"premium": "Premium", "enhanced": "Enhanced"},
}

var aloudJa = Aloud{
	Start: "話す", End: "話すのをやめる", Close: "閉じる", Change: "直す", Settings: "オンにする",
	Opening: "マイクを準備しています…", Hearing: "聞いています。そのままどうぞ", Pausing: "話し終えて少し待つと送ります", Waiting: "処理しています。続けて話せます", Reading: "答えを読んでいます。話し始めると止まります", Fixing: "聞くのを止めました。直したら送信してください",
	OnScreen: "実行するには画面をタップしてください", Tap: "これは声だけでは実行しません。画面をタップしてください", Nods: []string{"見てみますね", "少々お待ちください", "確認します", "いま調べています"}, Resume: Question{Title: fixed("当番を再開しますか？"), Body: body("対応中のチャットに、あなたのアカウントでの自動返信を再開します。"), Yes: "再開"}, Stop: "。", Gap: "",
	AppleTitle: "この言語の認識にはネットが必要です", AppleSub: "この iPhone だけでは認識できません。同意すると、話した音声が Apple に送られ、文字になって戻ります。式神は録音せず、音声も保存しません。設定でいつでもオフにできます。", AppleYes: "同意して話す",
	FetchTitle: "音声認識を一度だけダウンロード", FetchSub: "Apple から一度だけ取得します。その後はこの iPhone だけで認識し、音声は外に出ません。", FetchYes: "ダウンロード", Fetching: "音声認識をダウンロードしています…",
	Over: map[string]string{
		"denied": "マイクが許可されていないため、聞き取れません", "speech": "音声認識が許可されていないため、聞き取れません", "call": "着信などで中断しました。マイクをタップすると続けられます", "headset": "イヤホンが外れたため、音が漏れないように止めました", "net": "ネットにつながらないため聞き取れません。文字では入力できます",
		"far": "Mac につながらないため、話しても届きません", "quiet": "2 分間声が聞こえなかったため、止めました", "away": "アプリを離れると聞き取りを止めます。マイクをタップすると続けられます", "failed": "マイクを使えませんでした。ほかのアプリが使用中かもしれません", "ears": "音声認識を開始できませんでした。マイクをもう一度タップするか、入力してください", "load": "ダウンロードできませんでした。ネットワークを確認してもう一度どうぞ",
		"none": "この iPhone ではこの言語を認識できません。文字入力は使えます", "old": "先に Mac の式神を更新すると、ここで話せます",
	},
	Section: "アシスタントと話す", Voice: "答えを読む声", VoiceSub: "より自然な声は、iPhone の「設定 > アクセシビリティ」の読み上げからダウンロードできます", Best: "自動（いちばん良い声）", Try: "試す", Sample: "3 人が返信を待っています。", How: "話した内容の認識",
	HowIs:   map[string]string{"phone": "この iPhone で認識し、音声は外に出ません", "fetch": "初回に Apple から取得し、その後はこの iPhone で認識します", "apple": "この言語はネットが必要で、音声は Apple に送られます", "none": "この iPhone ではこの言語を認識できません"},
	Quality: map[string]string{"premium": "プレミアム", "enhanced": "拡張"},
}

var aloudEs = Aloud{
	Start: "Hablar", End: "Dejar de hablar", Close: "Cerrar", Change: "Corregir", Settings: "Activar",
	Opening: "Abriendo el micrófono…", Hearing: "Te escucho, habla", Pausing: "Haz una pausa y se envía", Waiting: "En ello. Puedes seguir hablando", Reading: "Leyendo la respuesta. Si hablas, se calla", Fixing: "Ya no escucho. Corrígelo y pulsa Enviar",
	OnScreen: "Para hacerlo, toca en la pantalla", Tap: "Para esto no basta con decirlo. Tócalo en la pantalla", Nods: []string{"Déjame ver", "Un momento, lo miro", "Voy a verlo", "Lo estoy buscando"}, Resume: Question{Title: fixed("¿Reanudar la guardia?"), Body: body("Los chats cubiertos volverán a tener respuestas desde tu cuenta."), Yes: "Reanudar"}, Stop: ".", Gap: " ",
	AppleTitle: "Este idioma necesita internet", AppleSub: "Este iPhone no lo entiende por sí solo. Si aceptas, el sonido de tu voz va a Apple y vuelve como texto. Shikigami no graba ni guarda sonido. Puedes desactivarlo en los ajustes.", AppleYes: "Aceptar y hablar",
	FetchTitle: "Descarga el reconocimiento de voz", FetchSub: "Viene de Apple, una sola vez. Después este iPhone te entiende por sí solo y el sonido no sale de él.", FetchYes: "Descargar", Fetching: "Descargando el reconocimiento de voz…",
	Over: map[string]string{
		"denied": "Sin el micrófono no puede oírte", "speech": "Sin el reconocimiento de voz no puede entenderte", "call": "Una llamada u otro sonido lo interrumpió. Toca el micrófono para seguir", "headset": "Se desconectaron los auriculares y paró para no leer en voz alta", "net": "Sin internet no puede entenderte. Puedes escribir",
		"far": "No se llega al Mac, así que lo que digas no llega", "quiet": "No se oyó nada en dos minutos, así que paró", "away": "Fuera de la app no escucha. Toca el micrófono para seguir", "failed": "El micrófono no se abrió. Quizá lo usa otra app", "ears": "El reconocimiento de voz no arrancó. Toca el micrófono otra vez o escribe", "load": "No se pudo descargar. Revisa la red e inténtalo otra vez",
		"none": "Este iPhone no entiende este idioma. Puedes escribir como siempre", "old": "Actualiza antes Shikigami en el Mac y podrás hablar aquí",
	},
	Section: "Hablar con el asistente", Voice: "Voz de las respuestas", VoiceSub: "Hay voces más naturales en Ajustes > Accesibilidad del iPhone, donde lee en voz alta", Best: "Automática, la mejor", Try: "Probar", Sample: "Tres personas esperan tu respuesta.", How: "Entender lo que dices",
	HowIs:   map[string]string{"phone": "En este iPhone. El sonido no sale de él", "fetch": "Se descarga de Apple la primera vez y luego funciona en este iPhone", "apple": "Este idioma necesita internet. El sonido va a Apple", "none": "Este iPhone no entiende este idioma"},
	Quality: map[string]string{"premium": "Premium", "enhanced": "Mejorada"},
}
