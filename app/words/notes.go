package words

import "fmt"

// Notes is what the page of memory says of the notes that memory-use keeps.
type Notes struct {
	Title     string
	Lead      string
	LeadSub   string
	Start     string
	Stop      string
	Here      string
	Count     func(n int) string
	OpenDir   string
	Alone     string
	AloneSub  string
	Connect   string
	Synced    string
	NotSynced string
	Waiting   func(n int) string
	Last      func(when string) string
	Never     string
	SyncNow   string
	Old       string
	OldSub    string
	Update    string
	// Broken: it is there and gave no answer.
	Broken, BrokenSub string
	Code              string
	CopyCode          string
	Pick              string
	PickHint          string
	PickSub           string
	Use               string
	New               string
	EmptyRepo         string
	Close             string
	Problems          map[string]string
	Fix               map[string]string
	Doing             map[string]string
	Troubles          map[string]string
	Whys              map[string]string
}

func counting(one, more string) func(int) string {
	return func(n int) string {
		if n == 1 {
			return fmt.Sprintf(one, n)
		}
		return fmt.Sprintf(more, n)
	}
}

var notesZh = Notes{
	Title:     "笔记",
	Lead:      "让 AI 记住你说过的事",
	LeadSub:   "换个会话也记得。笔记只存在这台电脑，不用注册。",
	Start:     "开始用",
	Stop:      "不等了",
	Here:      "存在这台电脑",
	Count:     counting("%d 条", "%d 条"),
	OpenDir:   "打开文件夹",
	Alone:     "没有同步",
	AloneSub:  "还没接仓库。这台电脑坏了，笔记就没了。",
	Connect:   "同步到我的仓库",
	Synced:    "已同步",
	NotSynced: "没同步上",
	Waiting:   counting("有 %d 条还没同步", "有 %d 条还没同步"),
	Last:      named("上次同步：%s"),
	Never:     "还没同步过",
	SyncNow:   "现在同步",
	Old:       "memory-use 有新版",
	OldSub:    "笔记照常能用。更新以后，这里会显示存在哪、有多少条。",
	Update:    "更新",
	Broken:    "memory-use 出错了", BrokenSub: "它装着，但没有回答。笔记还在，没有动过。",
	Code:      "在网页上输入这个代码",
	CopyCode:  "复制",
	Pick:      "放到哪个仓库",
	PickHint:  "找一个，或粘贴仓库地址",
	PickSub:   "只列私有的。仓库里原来的笔记都保留。",
	Use:       "用这个",
	New:       "在 GitHub 上建一个新的",
	EmptyRepo: "空的",
	Close:     "关闭",
	Problems:  map[string]string{"login": "GitHub 登录过期了。笔记都在这台电脑上，没有丢。", "offline": "连不上网。笔记都在这台电脑上，联网后会自己补上。", "public": "仓库变成公开的了，所以停了同步。请先在 GitHub 上改回私有。", "conflict": "两台电脑改了同一条。请让 AI 会话把笔记的冲突合好。", "secret": "有一条像是带了密码，所以没有同步。请让 AI 会话查一下笔记里的密钥。", "target": "文件夹连着的不是原来那个仓库，所以停了同步。请让 AI 会话看一下。", "busy": "别的会话正在写笔记，稍后会再试。", "off": "自动同步关着。", "stopped": "自动同步停了一天以上。", "other": "这次没同步上，稍后会再试。"},
	Fix:       map[string]string{"login": "重新登录", "off": "打开自动同步", "stopped": "打开自动同步"},
	Doing:     map[string]string{"read": "正在看里面有什么", "import": "正在存进笔记。多的话要半分钟左右", "undo": "正在撤回", "apple": "等苹果装好 git 和 python3。请在弹出的窗口里点「安装」", "install": "正在装 memory-use", "update": "正在更新 memory-use", "start": "正在建笔记文件夹", "gh": "正在装 gh", "login": "等你在 GitHub 网页上登录", "repos": "正在读你的仓库", "create": "等你在 GitHub 上点创建", "connect": "正在把笔记放进仓库", "sync": "正在同步"},
	Troubles:  map[string]string{"read": "没读成。", "import": "没存完。再导入一次就行，已经存好的不会重复。", "undo": "没撤回成。", "folder": "这个文件夹里没有 Markdown 笔记。", "web": "这个文件里没有记忆。请在网页版的设置里打开「记忆」，复制后粘贴到这里。", "apple": "git 和 python3 还没装上。", "install": "memory-use 没装上。", "update": "memory-use 没更新成。", "start": "笔记文件夹没建成。", "gh": "gh 没装上。", "login": "没登录上 GitHub。", "repos": "没读到你的仓库。", "create": "没等到新仓库。", "connect": "没接上。笔记都还在这台电脑上，没有变。", "sync": "没同步上。"},
	Whys:      map[string]string{"public": "这个仓库是公开的，笔记只放私有仓库。", "secret": "笔记里有像密码的内容，请让 AI 会话查一下。", "login": "GitHub 登录过期了，或者这个账号看不到它。", "offline": "连不上 GitHub。", "download": "下载不下来，请看一下网络。"},
}

var notesEn = Notes{
	Title:     "Notes",
	Lead:      "Have your AI remember what you tell it",
	LeadSub:   "Also in the next session. The notes stay on this computer, and no account is needed.",
	Start:     "Start",
	Stop:      "Stop waiting",
	Here:      "On this computer",
	Count:     counting("%d note", "%d notes"),
	OpenDir:   "Open folder",
	Alone:     "Not synced",
	AloneSub:  "No repository yet. If this computer breaks, the notes are gone.",
	Connect:   "Sync to my repository",
	Synced:    "Synced",
	NotSynced: "Not synced",
	Waiting:   counting("%d note is not synced yet", "%d notes are not synced yet"),
	Last:      named("Last synced: %s"),
	Never:     "Never synced yet",
	SyncNow:   "Sync now",
	Old:       "There is a newer memory-use",
	OldSub:    "Your notes work as before. After the update, this shows where they are and how many.",
	Update:    "Update",
	Broken:    "memory-use failed", BrokenSub: "It is installed and gave no answer. Your notes were not touched.",
	Code:      "Type this code on the page",
	CopyCode:  "Copy",
	Pick:      "Which repository?",
	PickHint:  "Find one, or paste its address",
	PickSub:   "Only private ones are listed. Notes that are there already stay.",
	Use:       "Use this one",
	New:       "Make a new one on GitHub",
	EmptyRepo: "Empty",
	Close:     "Close",
	Problems:  map[string]string{"login": "The sign-in to GitHub ran out. All notes are on this computer, none is lost.", "offline": "There is no connection. All notes are on this computer and follow once there is one.", "public": "The repository is public now, so syncing stopped. Make it private again on GitHub first.", "conflict": "Two computers changed the same note. Have an AI session settle the conflict in your notes.", "secret": "A note looks like it has a password in it, so nothing was synced. Have an AI session check your notes for secrets.", "target": "The folder is connected to another repository than before, so syncing stopped. Have an AI session look at it.", "busy": "Another session is writing notes. It is tried again later.", "off": "Syncing by itself is off.", "stopped": "Syncing by itself stopped more than a day ago.", "other": "It did not work this time and is tried again later."},
	Fix:       map[string]string{"login": "Sign in again", "off": "Turn on", "stopped": "Turn on"},
	Doing:     map[string]string{"read": "Looking what is in there", "import": "Saving the notes. Many of them take about half a minute", "undo": "Taking them back", "apple": "Waiting for Apple to install git and python3. Press Install in its window", "install": "Installing memory-use", "update": "Updating memory-use", "start": "Making the folder for the notes", "gh": "Installing gh", "login": "Waiting for you to sign in on GitHub’s page", "repos": "Reading your repositories", "create": "Waiting for you to press Create on GitHub", "connect": "Putting the notes into the repository", "sync": "Syncing"},
	Troubles:  map[string]string{"read": "It could not be read.", "import": "Not everything was saved. Import again: what is saved already is not saved twice.", "undo": "It was not taken back.", "folder": "There are no Markdown notes in that folder.", "web": "There is no memory in that file. Open Memory in the settings of the web app, copy it and paste it here.", "apple": "git and python3 are not installed yet.", "install": "memory-use was not installed.", "update": "memory-use was not updated.", "start": "The folder for the notes was not made.", "gh": "gh was not installed.", "login": "You are not signed in to GitHub.", "repos": "Your repositories could not be read.", "create": "No new repository showed up.", "connect": "It was not connected. The notes are still on this computer, unchanged.", "sync": "It was not synced."},
	Whys:      map[string]string{"public": "That repository is public, and notes only go to a private one.", "secret": "Something in the notes looks like a password. Have an AI session check it.", "login": "The sign-in to GitHub ran out, or this account cannot see it.", "offline": "GitHub cannot be reached.", "download": "The download failed. Check the connection."},
}

var notesJa = Notes{
	Title:     "メモ",
	Lead:      "話したことを AI に覚えてもらう",
	LeadSub:   "次のセッションでも覚えています。メモはこのパソコンにだけ保存し、登録は不要です。",
	Start:     "使い始める",
	Stop:      "待つのをやめる",
	Here:      "このパソコンに保存",
	Count:     counting("%d 件", "%d 件"),
	OpenDir:   "フォルダを開く",
	Alone:     "同期していません",
	AloneSub:  "リポジトリが未設定です。このパソコンが壊れるとメモは失われます。",
	Connect:   "自分のリポジトリに同期",
	Synced:    "同期済み",
	NotSynced: "同期できていません",
	Waiting:   counting("%d 件がまだ同期されていません", "%d 件がまだ同期されていません"),
	Last:      named("前回の同期：%s"),
	Never:     "まだ同期していません",
	SyncNow:   "今すぐ同期",
	Old:       "memory-use に新しい版があります",
	OldSub:    "メモはこれまでどおり使えます。更新すると、保存場所と件数がここに出ます。",
	Update:    "更新する",
	Broken:    "memory-use でエラーが起きました", BrokenSub: "入っていますが、応答がありません。メモはそのままです。",
	Code:      "ページでこのコードを入力",
	CopyCode:  "コピー",
	Pick:      "どのリポジトリに入れますか？",
	PickHint:  "探すか、アドレスを貼り付け",
	PickSub:   "非公開のものだけを表示します。元からあるメモはそのまま残ります。",
	Use:       "これを使う",
	New:       "GitHub で新しく作る",
	EmptyRepo: "空",
	Close:     "閉じる",
	Problems:  map[string]string{"login": "GitHub のログインが切れています。メモはすべてこのパソコンにあります。", "offline": "ネットにつながりません。メモはこのパソコンにあり、つながると自動で同期します。", "public": "リポジトリが公開になったため、同期を止めました。先に GitHub で非公開に戻してください。", "conflict": "2 台のパソコンが同じメモを変えました。AI のセッションに、メモの競合をまとめるよう頼んでください。", "secret": "パスワードらしいものを含むメモがあるため、同期しませんでした。AI のセッションに確認を頼んでください。", "target": "フォルダが前と別のリポジトリにつながっているため、同期を止めました。AI のセッションに確認を頼んでください。", "busy": "別のセッションがメモを書いています。あとでもう一度試します。", "off": "自動同期がオフです。", "stopped": "自動同期が 1 日以上止まっています。", "other": "今回は同期できませんでした。あとでもう一度試します。"},
	Fix:       map[string]string{"login": "ログインし直す", "off": "自動同期をオン", "stopped": "自動同期をオン"},
	Doing:     map[string]string{"read": "中身を確かめています", "import": "メモに保存しています。多いと 30 秒ほどかかります", "undo": "取り消しています", "apple": "git と python3 のインストールを待っています。Apple の画面で「インストール」を押してください", "install": "memory-use を入れています", "update": "memory-use を更新しています", "start": "メモのフォルダを作っています", "gh": "gh を入れています", "login": "GitHub のページでのログインを待っています", "repos": "リポジトリを読んでいます", "create": "GitHub で作成を押すのを待っています", "connect": "メモをリポジトリに入れています", "sync": "同期しています"},
	Troubles:  map[string]string{"read": "読めませんでした。", "import": "すべては保存できませんでした。もう一度取り込んでください。保存済みのものは重複しません。", "undo": "取り消せませんでした。", "folder": "このフォルダに Markdown のメモはありません。", "web": "このファイルに記憶はありません。Web 版の設定で「メモリ」を開き、コピーしてここに貼り付けてください。", "apple": "git と python3 がまだ入っていません。", "install": "memory-use を入れられませんでした。", "update": "memory-use を更新できませんでした。", "start": "メモのフォルダを作れませんでした。", "gh": "gh を入れられませんでした。", "login": "GitHub にログインできませんでした。", "repos": "リポジトリを読めませんでした。", "create": "新しいリポジトリが見つかりませんでした。", "connect": "つなげませんでした。メモはこのパソコンにそのまま残っています。", "sync": "同期できませんでした。"},
	Whys:      map[string]string{"public": "このリポジトリは公開されています。メモは非公開のものにだけ入れます。", "secret": "メモにパスワードらしいものがあります。AI のセッションに確認を頼んでください。", "login": "GitHub のログインが切れたか、このアカウントでは見られません。", "offline": "GitHub につながりません。", "download": "ダウンロードできませんでした。ネットの接続を確認してください。"},
}

var notesEs = Notes{
	Title:     "Notas",
	Lead:      "Que tu IA recuerde lo que le cuentas",
	LeadSub:   "También en la próxima sesión. Las notas se quedan en este equipo y no hace falta cuenta.",
	Start:     "Empezar",
	Stop:      "Dejar de esperar",
	Here:      "En este equipo",
	Count:     counting("%d nota", "%d notas"),
	OpenDir:   "Abrir carpeta",
	Alone:     "Sin sincronizar",
	AloneSub:  "Aún no hay repositorio. Si este equipo se estropea, las notas se pierden.",
	Connect:   "Sincronizar con mi repositorio",
	Synced:    "Sincronizado",
	NotSynced: "Sin sincronizar",
	Waiting:   counting("Falta %d nota por sincronizar", "Faltan %d notas por sincronizar"),
	Last:      named("Última vez: %s"),
	Never:     "Aún no se ha sincronizado",
	SyncNow:   "Sincronizar ahora",
	Old:       "Hay una versión nueva de memory-use",
	OldSub:    "Tus notas funcionan como siempre. Tras actualizar, aquí verás dónde están y cuántas son.",
	Update:    "Actualizar",
	Broken:    "memory-use falló", BrokenSub: "Está instalado, pero no respondió. Tus notas siguen igual.",
	Code:      "Escribe este código en la página",
	CopyCode:  "Copiar",
	Pick:      "¿En qué repositorio?",
	PickHint:  "Busca uno o pega su dirección",
	PickSub:   "Solo se muestran los privados. Las notas que ya estén allí se quedan.",
	Use:       "Usar este",
	New:       "Crear uno nuevo en GitHub",
	EmptyRepo: "Vacío",
	Close:     "Cerrar",
	Problems:  map[string]string{"login": "La sesión de GitHub ha caducado. Todas las notas están en este equipo.", "offline": "No hay conexión. Las notas están en este equipo y se sincronizarán cuando la haya.", "public": "El repositorio ahora es público, así que se paró la sincronización. Antes hazlo privado en GitHub.", "conflict": "Dos equipos cambiaron la misma nota. Pide a una sesión de IA que resuelva el conflicto.", "secret": "Una nota parece tener una contraseña, así que no se sincronizó nada. Pide a una sesión de IA que lo revise.", "target": "La carpeta está conectada a otro repositorio, así que se paró la sincronización. Pide a una sesión de IA que lo mire.", "busy": "Otra sesión está escribiendo notas. Se intentará más tarde.", "off": "La sincronización automática está desactivada.", "stopped": "La sincronización automática lleva más de un día parada.", "other": "Esta vez no funcionó. Se intentará más tarde."},
	Fix:       map[string]string{"login": "Entrar de nuevo", "off": "Activar", "stopped": "Activar"},
	Doing:     map[string]string{"read": "Mirando qué hay", "import": "Guardando las notas. Si son muchas, tarda medio minuto", "undo": "Deshaciendo", "apple": "Esperando a que Apple instale git y python3. Pulsa Instalar en su ventana", "install": "Instalando memory-use", "update": "Actualizando memory-use", "start": "Creando la carpeta de las notas", "gh": "Instalando gh", "login": "Esperando a que entres en la página de GitHub", "repos": "Leyendo tus repositorios", "create": "Esperando a que pulses Crear en GitHub", "connect": "Guardando las notas en el repositorio", "sync": "Sincronizando"},
	Troubles:  map[string]string{"read": "No se pudo leer.", "import": "No se guardó todo. Importa otra vez: lo ya guardado no se repite.", "undo": "No se pudo deshacer.", "folder": "En esa carpeta no hay notas Markdown.", "web": "En ese archivo no hay memoria. Abre Memoria en los ajustes de la versión web, cópiala y pégala aquí.", "apple": "git y python3 aún no están instalados.", "install": "No se pudo instalar memory-use.", "update": "No se pudo actualizar memory-use.", "start": "No se pudo crear la carpeta de las notas.", "gh": "No se pudo instalar gh.", "login": "No has entrado en GitHub.", "repos": "No se pudieron leer tus repositorios.", "create": "No apareció ningún repositorio nuevo.", "connect": "No se pudo conectar. Las notas siguen en este equipo, sin cambios.", "sync": "No se pudo sincronizar."},
	Whys:      map[string]string{"public": "Ese repositorio es público, y las notas solo van a uno privado.", "secret": "Algo en las notas parece una contraseña. Pide a una sesión de IA que lo revise.", "login": "La sesión de GitHub ha caducado o esta cuenta no puede verlo.", "offline": "No se puede conectar con GitHub.", "download": "Falló la descarga. Revisa la conexión."},
}
