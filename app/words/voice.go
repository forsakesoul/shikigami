package words

// Voice is what the app says of the Skill that gives replies their voice.
type Voice struct {
	Setting, Sub, Default string
	Alone, Cut, Changed   string
	// Broken says why the chosen one is not used; Why has the reasons by their
	// state.
	Broken func(why string) string
	Why    map[string]string
}

var voiceZh = Voice{
	Setting: "回复的语气", Sub: "选一个你自己的 Skill 决定代写回复的口吻。它的正文会交给写草稿的 AI。", Default: "默认",
	Alone: "附属文件不会带给自动草稿。", Cut: "自动草稿最多用约 4000 个字符，尽量按整行截。", Changed: "已经换好",
	Broken: func(why string) string {
		return "现在用默认语气：这个 Skill " + why + "。你的选择仍然保留。"
	},
	Why: map[string]string{"missing": "找不到了", "file": "不是普通的 SKILL.md", "big": "超过 256 KiB", "empty": "没有内容", "binary": "不是文本", "unreadable": "读不了"},
}

var voiceEn = Voice{
	Setting: "Voice of replies", Sub: "A Skill of yours says how drafted replies sound. Its text goes to the AI that writes them.", Default: "Default",
	Alone: "Files beside it are not given to drafts made automatically.", Cut: "Drafts made automatically use at most about 4,000 characters, cut at a line where possible.", Changed: "Changed",
	Broken: func(why string) string { return "The default holds: this Skill " + why + ". Your choice is kept." },
	Why:    map[string]string{"missing": "is not there any more", "file": "is not a regular SKILL.md", "big": "is larger than 256 KiB", "empty": "says nothing", "binary": "is not text", "unreadable": "cannot be read"},
}

var voiceJa = Voice{
	Setting: "返信の口調", Sub: "下書きの口調を自分の Skill で決めます。本文は下書きを書く AI に渡ります。", Default: "標準",
	Alone: "隣のファイルは自動の下書きに渡りません。", Cut: "下書きの自動作成には最大で約 4,000 文字を使い、できるだけ行の区切りで切ります。", Changed: "切り替えました",
	Broken: func(why string) string {
		return "今は標準の口調です。この Skill は" + why + "。選択はそのまま残ります。"
	},
	Why: map[string]string{"missing": "見つかりません", "file": "通常の SKILL.md ではありません", "big": "256 KiB を超えています", "empty": "内容がありません", "binary": "テキストではありません", "unreadable": "読み取れません"},
}

var voiceEs = Voice{
	Setting: "Voz de las respuestas", Sub: "Una Skill tuya decide cómo suenan los borradores. Su texto va a la IA que los escribe.", Default: "Predeterminada",
	Alone: "Los archivos de al lado no llegan a los borradores automáticos.", Cut: "Los borradores automáticos usan como máximo unos 4.000 caracteres, cortados por línea cuando se puede.", Changed: "Cambiada",
	Broken: func(why string) string {
		return "Vale la predeterminada: esta Skill " + why + ". Tu elección se conserva."
	},
	Why: map[string]string{"missing": "ya no existe", "file": "no es un SKILL.md normal", "big": "pasa de 256 KiB", "empty": "está vacía", "binary": "no es texto", "unreadable": "no se puede leer"},
}
