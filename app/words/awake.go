package words

// Awake is about a Mac that does not fall asleep while on-call answers.
type Awake struct{ Ask, Why, Yes, No, Setting, Sub, On, Off string }

var awakeZh = Awake{
	Ask: "插着电时，不让 Mac 自己睡着？", Why: "Mac 一睡，就没人替你看消息了。屏幕照常关，合上盖子还是会睡。以后在「设置 > 通用」里改。",
	Yes: "别睡", No: "照常睡", Setting: "插着电时不让 Mac 睡", Sub: "只在接管着聊天时有效。屏幕照常关，合上盖子还是会睡。",
	On: "插着电、接管着聊天时，这台 Mac 不会自己睡着", Off: "Mac 照常睡",
}

var awakeEn = Awake{
	Ask: "Keep the Mac awake while it is plugged in?", Why: "Once the Mac sleeps, nobody reads your messages. The screen still turns off, and closing the lid still puts it to sleep. You can change this under Settings > General.",
	Yes: "Keep awake", No: "Let it sleep", Setting: "Keep the Mac awake while plugged in", Sub: "Only while chats are covered. The screen still turns off, and closing the lid still puts it to sleep.",
	On: "Plugged in and with chats covered, this Mac no longer falls asleep by itself", Off: "The Mac sleeps as usual",
}

var awakeJa = Awake{
	Ask: "電源につないでいる間、Mac をスリープさせませんか？", Why: "Mac がスリープすると、メッセージを確認できません。画面は通常どおり消え、ふたを閉じるとスリープします。あとで「設定 > 一般」から変えられます。",
	Yes: "スリープさせない", No: "通常どおり", Setting: "電源接続中は Mac をスリープさせない", Sub: "チャットを引き受けている間だけ有効です。画面は通常どおり消え、ふたを閉じるとスリープします。",
	On: "電源につないでチャットを引き受けている間、この Mac は自動でスリープしません", Off: "Mac は通常どおりスリープします",
}

var awakeEs = Awake{
	Ask: "¿Mantener el Mac despierto mientras está enchufado?", Why: "Si el Mac se duerme, nadie lee tus mensajes. La pantalla se apaga igual y al cerrar la tapa se duerme. Puedes cambiarlo en Ajustes > General.",
	Yes: "Mantener despierto", No: "Dejar que duerma", Setting: "Mantener el Mac despierto si está enchufado", Sub: "Solo mientras haya chats atendidos. La pantalla se apaga igual y al cerrar la tapa se duerme.",
	On: "Enchufado y con chats atendidos, este Mac ya no se duerme solo", Off: "El Mac se duerme como siempre",
}
