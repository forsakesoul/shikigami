package words

import "fmt"

// Hide is about whom the page of the people leaves out, and who is not sorted
// into work or private life yet.
type Hide struct {
	// Unsorted is the name of that circle, UnsortedN how many are in it, and
	// Beside the half of the graph with private life and them.
	Unsorted  string
	UnsortedN func(int) string
	Beside    string
	// NoLife is for a private life with nobody in it, and PutIn the way to put
	// those there whom the user has talked with.
	NoLife string
	PutIn  func(int) string
	// Seldom is over those who only said a few words in a group.
	Seldom string
	// Sort is what a circle is chosen for, ToNone the way out of private life.
	Sort, ToNone, PickAll string
	// Fill has all that is not known of somebody behind it.
	Fill string
	// App leaves the people of a whole app out, on a card, and KeepOut where the
	// apps are listed. Gone and Back tell that it was done.
	App, Gone, Back         func(app string) string
	KeepOut, Show, Off, Why string
	// AllRooms is for no group in particular, and ByRoom what one is picked for.
	AllRooms, ByRoom string
	// ToWork puts somebody of a private app with work, NotWork takes them out
	// again, and PlacedWhy says what that does not change.
	ToWork, NotWork, PlacedWhy string
}

var hideZh = Hide{
	Unsorted: "未分类", UnsortedN: func(n int) string { return fmt.Sprintf("%d 人未分类", n) }, Beside: "生活、未分类",
	NoLife: "生活里还没有人", PutIn: func(n int) string { return fmt.Sprintf("把聊过的 %d 个人放进来", n) }, Seldom: "只在群里说过几句",
	Sort: "归类", ToNone: "移出生活", PickAll: "全选", Fill: "补资料",
	App: named("不看%s的人"), Gone: named("不看%s的人了，也不再为人脉读那里的聊天"), Back: named("%s的人又显示了"),
	KeepOut: "不在人脉里显示", Show: "重新显示", Off: "不显示", Why: "人脉里不显示这里的人，也不为人脉读这里的聊天。记下的还在，值班照常",
	AllRooms: "全部群", ByRoom: "按群看",
	ToWork: "归到工作", NotWork: "移出工作", PlacedWhy: "只在人脉里归到工作。你们的聊天还是私人的，工作会话看不到。",
}

var hideEn = Hide{
	Unsorted: "Unsorted", UnsortedN: func(n int) string { return fmt.Sprintf("%d unsorted", n) }, Beside: "Private, unsorted",
	NoLife: "Nobody in private life yet", PutIn: func(n int) string { return fmt.Sprintf("Put in the %d you have talked with", n) }, Seldom: "Only a few words in a group",
	Sort: "Belongs to", ToNone: "Not private life", PickAll: "Select all", Fill: "Add details",
	App: named("Hide people from %s"), Gone: named("People from %s are hidden, and chats there are no longer read for this page"), Back: named("People from %s show again"),
	KeepOut: "Hide from People", Show: "Show again", Off: "Hidden", Why: "People from here are hidden, and chats here are not read for this page. Notes are kept, and on-call goes on as before",
	AllRooms: "All groups", ByRoom: "Show one group",
	ToWork: "Move to work", NotWork: "Not work", PlacedWhy: "With work on this page only. Your chats stay private, and sessions for work do not see them.",
}

var hideJa = Hide{
	Unsorted: "未分類", UnsortedN: func(n int) string { return fmt.Sprintf("未分類 %d 人", n) }, Beside: "プライベート、未分類",
	NoLife: "プライベートにはまだ誰もいません", PutIn: func(n int) string { return fmt.Sprintf("話したことのある %d 人を入れる", n) }, Seldom: "グループで少し話しただけ",
	Sort: "分類", ToNone: "プライベートから外す", PickAll: "すべて選択", Fill: "情報を足す",
	App: named("%s の人を表示しない"), Gone: named("%s の人を非表示にしました。人脈のためにそこのチャットを読むこともやめます"), Back: named("%s の人をまた表示します"),
	KeepOut: "人脈に表示しない", Show: "また表示する", Off: "非表示", Why: "ここの人は人脈に表示せず、人脈のためにチャットを読むこともしません。記録は残り、当番はそのまま続きます",
	AllRooms: "すべてのグループ", ByRoom: "グループで絞り込む",
	ToWork: "仕事に移す", NotWork: "仕事から外す", PlacedWhy: "仕事に入れるのはこのページの表示だけです。チャットは私的なままで、仕事のセッションからは見えません。",
}

var hideEs = Hide{
	Unsorted: "Sin clasificar", UnsortedN: func(n int) string { return fmt.Sprintf("%d sin clasificar", n) }, Beside: "Privado, sin clasificar",
	NoLife: "Aún no hay nadie en la vida privada", PutIn: func(n int) string { return fmt.Sprintf("Poner a las %d personas con las que has hablado", n) }, Seldom: "Solo unas palabras en un grupo",
	Sort: "Clasificar", ToNone: "Quitar de lo privado", PickAll: "Elegir todo", Fill: "Añadir datos",
	App: named("Ocultar a la gente de %s"), Gone: named("La gente de %s está oculta y sus chats ya no se leen para esta página"), Back: named("La gente de %s se ve de nuevo"),
	KeepOut: "No mostrar en Personas", Show: "Mostrar de nuevo", Off: "Oculto", Why: "Aquí no se muestra a nadie ni se leen los chats para esta página. Lo anotado se conserva y la guardia sigue igual",
	AllRooms: "Todos los grupos", ByRoom: "Ver un grupo",
	ToWork: "Pasar a trabajo", NotWork: "Quitar del trabajo", PlacedWhy: "Está en trabajo solo en esta página. Vuestros chats siguen siendo privados y las sesiones de trabajo no los ven.",
}
