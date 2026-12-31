package words

import "fmt"

// Bring is what the page of memory says while it brings in what other AIs know.
type Bring struct {
	Title      string
	Sub        string
	Go         string
	Ask        string
	AskSub     string
	None       string
	NotNow     string
	Folder     string
	Web        string
	Paste      string
	PasteHint  string
	Add        string
	PickFolder string
	PickWeb    string
	TooLong    string
	Read       string
	Files      func(n int) string
	Look       string
	LookSub    string
	Of         func(on, all int) string
	All        string
	Show       string
	Hide       string
	More       func(n int) string
	Merged     func(n int) string
	Already    func(n int) string
	Long       func(n int) string
	Secrets    func(n int) string
	Personal   func(n int) string
	Same       string
	SameSub    string
	Mine       string
	Theirs     string
	Back       string
	Take       func(n int) string
	Batch      func(when string, n int) string
	Undo       string
	Added      func(n int) string
	Left       func(n int) string
	Removed    func(n int) string
	Kept       func(names string) string
	Kinds      map[string]string
	Whys       map[string]string
	Picks      map[string]string
}

var bringZh = Bring{
	Title:      "从别处带进来",
	Sub:        "Claude Code、Codex、笔记文件夹、网页版记住的事",
	Go:         "导入",
	Ask:        "把这些也带进来吗？",
	AskSub:     "勾了才读，原来的文件不会改。挑的时候不用 AI，内容不离开这台电脑。",
	None:       "这台电脑上没找到别的 AI 的记忆。可以选一个文件夹，或粘贴进来。",
	NotNow:     "先不用",
	Folder:     "选文件夹",
	Web:        "网页版导出的文件",
	Paste:      "粘贴",
	PasteHint:  "把 ChatGPT 或 Claude 网页版「记忆」里的内容粘贴到这里",
	Add:        "加进来",
	PickFolder: "选一个放 Markdown 笔记的文件夹",
	PickWeb:    "选 ChatGPT 或 Claude 导出的 .zip",
	TooLong:    "太长了，分几次粘贴吧",
	Read:       "看看里面有什么",
	Files:      counting("%d 个文件", "%d 个文件"),
	Look:       "带哪些进来？",
	LookSub:    "还没存。项目进度、临时的事和规则文件默认不勾。",
	Of:         func(on, all int) string { return fmt.Sprintf("勾了 %d / %d 条", on, all) },
	All:        "全选",
	Show:       "看每一条",
	Hide:       "收起",
	More:       counting("还有 %d 组", "还有 %d 组"),
	Merged:     counting("%d 条重复，合成了一条", "%d 条重复，已经合并"),
	Already:    counting("%d 条已经在笔记里", "%d 条已经在笔记里"),
	Long:       counting("%d 条太长，没带", "%d 条太长，没带"),
	Secrets:    counting("%d 条像密码或密钥，不会带进来：", "%d 条像密码或密钥，不会带进来："),
	Personal:   counting("%d 条有证件、卡号或住址，不会带进来，可以放进 profile-use：", "%d 条有证件、卡号或住址，不会带进来，可以放进 profile-use："),
	Same:       "和已有的笔记同名",
	SameSub:    "默认留原来的。换成导入的，旧的也不删，只标成已废弃。",
	Mine:       "原来的",
	Theirs:     "导入的",
	Back:       "上一步",
	Take:       counting("存进笔记（%d 条）", "存进笔记（%d 条）"),
	Batch:      func(when string, n int) string { return fmt.Sprintf("%s 导入了 %d 条", when, n) },
	Undo:       "撤回",
	Added:      counting("存好了 %d 条", "存好了 %d 条"),
	Left:       counting("%d 条没存上", "%d 条没存上"),
	Removed:    counting("撤回了 %d 条", "撤回了 %d 条"),
	Kept:       named("你改过，留着：%s"),
	Kinds:      map[string]string{"claude": "Claude Code 自动记忆", "claude-md": "CLAUDE.md 和规则", "codex": "Codex 记忆", "agents": "AGENTS.md", "folder": "文件夹", "web": "网页版导出", "paste": "粘贴的内容"},
	Whys:       map[string]string{"project": "项目进度", "temp": "可能是临时的", "rule": "规则", "session": "会话摘要"},
	Picks:      map[string]string{"old": "留原来的", "new": "换成导入的", "both": "两条都留"},
}

var bringEn = Bring{
	Title:      "Bring in from elsewhere",
	Sub:        "What Claude Code, Codex, a folder of notes or the web apps remember",
	Go:         "Import",
	Ask:        "Bring these in as well?",
	AskSub:     "Only what you tick is read, and the files stay as they are. Sorting it uses no AI, and nothing leaves this computer for it.",
	None:       "No memory of another AI was found on this computer. Choose a folder, or paste it.",
	NotNow:     "Not now",
	Folder:     "Choose folder",
	Web:        "File from the web app",
	Paste:      "Paste",
	PasteHint:  "Paste what ChatGPT or Claude on the web lists under Memory",
	Add:        "Add",
	PickFolder: "Choose a folder of Markdown notes",
	PickWeb:    "Choose the .zip that ChatGPT or Claude exported",
	TooLong:    "That is too long. Paste it in several parts",
	Read:       "See what is in there",
	Files:      counting("%d file", "%d files"),
	Look:       "Which ones?",
	LookSub:    "Nothing is saved yet. Project status, temporary things and rules are not ticked.",
	Of:         func(on, all int) string { return fmt.Sprintf("%d of %d ticked", on, all) },
	All:        "Tick all",
	Show:       "Show each",
	Hide:       "Hide",
	More:       counting("%d more group", "%d more groups"),
	Merged:     counting("%d was there twice and is merged", "%d were there twice and are merged"),
	Already:    counting("%d is among your notes already", "%d are among your notes already"),
	Long:       counting("%d is too long and left out", "%d are too long and left out"),
	Secrets:    counting("%d looks like a password or key and stays out:", "%d look like passwords or keys and stay out:"),
	Personal:   counting("%d has a document, card or address in it and stays out. profile-use is the place for it:", "%d have documents, cards or addresses in them and stay out. profile-use is the place for them:"),
	Same:       "A note has the same name",
	SameSub:    "Yours stays unless you choose otherwise. If you take the imported one, yours is only marked as outdated.",
	Mine:       "Yours",
	Theirs:     "Imported",
	Back:       "Back",
	Take:       counting("Save %d note", "Save %d notes"),
	Batch:      func(when string, n int) string { return fmt.Sprintf("%s: %d imported", when, n) },
	Undo:       "Take back",
	Added:      counting("%d note saved", "%d notes saved"),
	Left:       counting("%d was not saved", "%d were not saved"),
	Removed:    counting("%d taken back", "%d taken back"),
	Kept:       named("You edited these, so they stay: %s"),
	Kinds:      map[string]string{"claude": "Memory of Claude Code", "claude-md": "CLAUDE.md and rules", "codex": "Memory of Codex", "agents": "AGENTS.md", "folder": "Folder", "web": "Web export", "paste": "Pasted"},
	Whys:       map[string]string{"project": "Project status", "temp": "Maybe temporary", "rule": "Rule", "session": "Session summary"},
	Picks:      map[string]string{"old": "Keep mine", "new": "Take the imported one", "both": "Keep both"},
}

var bringJa = Bring{
	Title:      "ほかから取り込む",
	Sub:        "Claude Code、Codex、メモのフォルダ、Web 版が覚えていること",
	Go:         "取り込む",
	Ask:        "これも取り込みますか？",
	AskSub:     "チェックしたものだけを読み、元のファイルは変えません。選ぶ段階では AI を使わず、内容はこのパソコンから出ません。",
	None:       "このパソコンにほかの AI の記憶は見つかりませんでした。フォルダを選ぶか、貼り付けてください。",
	NotNow:     "今はしない",
	Folder:     "フォルダを選ぶ",
	Web:        "Web 版の書き出しファイル",
	Paste:      "貼り付け",
	PasteHint:  "ChatGPT や Claude の Web 版の「メモリ」の内容をここに貼り付け",
	Add:        "追加する",
	PickFolder: "Markdown のメモが入ったフォルダを選ぶ",
	PickWeb:    "ChatGPT か Claude から書き出した .zip を選ぶ",
	TooLong:    "長すぎます。何回かに分けて貼り付けてください",
	Read:       "中身を見る",
	Files:      counting("%d ファイル", "%d ファイル"),
	Look:       "どれを取り込みますか？",
	LookSub:    "まだ保存していません。プロジェクトの進み具合、一時的なこと、ルールのファイルは外してあります。",
	Of:         func(on, all int) string { return fmt.Sprintf("%d / %d 件を選択", on, all) },
	All:        "すべて選ぶ",
	Show:       "1 件ずつ見る",
	Hide:       "閉じる",
	More:       counting("ほか %d グループ", "ほか %d グループ"),
	Merged:     counting("%d 件は重複のためまとめました", "%d 件は重複のためまとめました"),
	Already:    counting("%d 件はすでにメモにあります", "%d 件はすでにメモにあります"),
	Long:       counting("%d 件は長すぎるため外しました", "%d 件は長すぎるため外しました"),
	Secrets:    counting("%d 件はパスワードやキーのようなので取り込みません：", "%d 件はパスワードやキーのようなので取り込みません："),
	Personal:   counting("%d 件は証明書、カード番号、住所を含むので取り込みません。profile-use に入れてください：", "%d 件は証明書、カード番号、住所を含むので取り込みません。profile-use に入れてください："),
	Same:       "同じ名前のメモがあります",
	SameSub:    "選ばなければ今のメモを残します。取り込むほうに替えても、今のメモは消さず、古いものとして印を付けます。",
	Mine:       "今のメモ",
	Theirs:     "取り込むメモ",
	Back:       "前へ",
	Take:       counting("メモに保存（%d 件）", "メモに保存（%d 件）"),
	Batch:      func(when string, n int) string { return fmt.Sprintf("%s に %d 件を取り込みました", when, n) },
	Undo:       "取り消す",
	Added:      counting("%d 件を保存しました", "%d 件を保存しました"),
	Left:       counting("%d 件は保存できませんでした", "%d 件は保存できませんでした"),
	Removed:    counting("%d 件を取り消しました", "%d 件を取り消しました"),
	Kept:       named("編集されているので残しました：%s"),
	Kinds:      map[string]string{"claude": "Claude Code の自動メモリ", "claude-md": "CLAUDE.md とルール", "codex": "Codex のメモリ", "agents": "AGENTS.md", "folder": "フォルダ", "web": "Web 版の書き出し", "paste": "貼り付けた内容"},
	Whys:       map[string]string{"project": "プロジェクトの進み具合", "temp": "一時的かもしれません", "rule": "ルール", "session": "セッションの要約"},
	Picks:      map[string]string{"old": "今のメモを残す", "new": "取り込むほうに替える", "both": "両方残す"},
}

var bringEs = Bring{
	Title:      "Traer de otros sitios",
	Sub:        "Lo que recuerdan Claude Code, Codex, una carpeta de notas o las versiones web",
	Go:         "Importar",
	Ask:        "¿Traer también esto?",
	AskSub:     "Solo se lee lo que marques, y los archivos no cambian. Para ordenarlo no se usa IA y nada sale de este equipo.",
	None:       "No se encontró memoria de otra IA en este equipo. Elige una carpeta o pégala.",
	NotNow:     "Ahora no",
	Folder:     "Elegir carpeta",
	Web:        "Archivo de la versión web",
	Paste:      "Pegar",
	PasteHint:  "Pega aquí lo que ChatGPT o Claude en la web muestran en Memoria",
	Add:        "Añadir",
	PickFolder: "Elige una carpeta con notas Markdown",
	PickWeb:    "Elige el .zip exportado de ChatGPT o Claude",
	TooLong:    "Es demasiado largo. Pégalo en varias partes",
	Read:       "Ver qué hay",
	Files:      counting("%d archivo", "%d archivos"),
	Look:       "¿Cuáles?",
	LookSub:    "Aún no se ha guardado nada. El estado de proyectos, lo temporal y las reglas no están marcados.",
	Of:         func(on, all int) string { return fmt.Sprintf("%d de %d marcadas", on, all) },
	All:        "Marcar todo",
	Show:       "Ver cada una",
	Hide:       "Ocultar",
	More:       counting("%d grupo más", "%d grupos más"),
	Merged:     counting("%d estaba repetida y se unió", "%d estaban repetidas y se unieron"),
	Already:    counting("%d ya está en tus notas", "%d ya están en tus notas"),
	Long:       counting("%d es demasiado larga y se deja fuera", "%d son demasiado largas y se dejan fuera"),
	Secrets:    counting("%d parece una contraseña o clave y se queda fuera:", "%d parecen contraseñas o claves y se quedan fuera:"),
	Personal:   counting("%d tiene un documento, tarjeta o dirección y se queda fuera. Su lugar es profile-use:", "%d tienen documentos, tarjetas o direcciones y se quedan fuera. Su lugar es profile-use:"),
	Same:       "Hay una nota con el mismo nombre",
	SameSub:    "La tuya se queda si no eliges otra cosa. Si tomas la importada, la tuya solo se marca como obsoleta.",
	Mine:       "La tuya",
	Theirs:     "Importada",
	Back:       "Atrás",
	Take:       counting("Guardar %d nota", "Guardar %d notas"),
	Batch:      func(when string, n int) string { return fmt.Sprintf("%s: %d importadas", when, n) },
	Undo:       "Deshacer",
	Added:      counting("%d nota guardada", "%d notas guardadas"),
	Left:       counting("%d no se guardó", "%d no se guardaron"),
	Removed:    counting("%d retirada", "%d retiradas"),
	Kept:       named("Las editaste, así que se quedan: %s"),
	Kinds:      map[string]string{"claude": "Memoria de Claude Code", "claude-md": "CLAUDE.md y reglas", "codex": "Memoria de Codex", "agents": "AGENTS.md", "folder": "Carpeta", "web": "Exportación web", "paste": "Lo pegado"},
	Whys:       map[string]string{"project": "Estado de proyecto", "temp": "Quizá temporal", "rule": "Regla", "session": "Resumen de sesión"},
	Picks:      map[string]string{"old": "Dejar la mía", "new": "Tomar la importada", "both": "Dejar las dos"},
}
