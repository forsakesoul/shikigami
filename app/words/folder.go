package words

// Folder asks the user to confirm the folder in which sessions for chats open.
type Folder struct{ Title, Text, Go string }

var folderZh = Folder{
	Title: "确认一次会话用的文件夹", Go: "去确认",
	Text: "式神给聊天开的会话放在这个文件夹里。没确认过，你不在时会话会停在 Claude Code 的确认页，不干活。点「去确认」，在打开的标签里选「Yes, I trust this folder」，回车，标签会自己关掉。只用做一次。",
}

var folderEn = Folder{
	Title: "Confirm the folder for sessions once", Go: "Confirm",
	Text: "Sessions that Shikigami opens for a chat start in this folder. Until you confirm it, they stop at a question of Claude Code while you are away. Click Confirm, choose “Yes, I trust this folder” in the tab that opens and press Enter. The tab closes by itself, and you do this only once.",
}

var folderJa = Folder{
	Title: "セッション用のフォルダーを一度だけ確認", Go: "確認する",
	Text: "式神がチャット用に開くセッションは、このフォルダーで始まります。確認しないと、不在のときに Claude Code の確認画面で止まります。「確認する」を押し、開いたタブで「Yes, I trust this folder」を選んで Enter を押してください。タブは自動で閉じます。一度だけで済みます。",
}

var folderEs = Folder{
	Title: "Confirma una vez la carpeta de las sesiones", Go: "Confirmar",
	Text: "Las sesiones que Shikigami abre para un chat empiezan en esta carpeta. Si no la confirmas, se paran en una pregunta de Claude Code cuando no estás. Haz clic en Confirmar, elige «Yes, I trust this folder» en la pestaña que se abre y pulsa Intro. La pestaña se cierra sola, y solo se hace una vez.",
}
