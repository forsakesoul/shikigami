package words

import (
	"fmt"
	"strconv"
	"time"
)

// Recall is what brings somebody back to mind: impressions, how to reach them,
// and what is still open between them and the user.
type Recall struct {
	// Title is over the impressions, Note adds one, Hint shows in its field.
	Title, Note, Hint string
	More              func(int) string
	Less              string
	// Change, First and Delete are what can be done with one. Own is by the user.
	Change, First, Delete, Own string
	// Gist is the sentence on who somebody is.
	Gist string
	// Reach is over the numbers. Whats names each, Add adds one.
	Reach     string
	Whats     map[string]string
	Copy      string
	Is, IsNot string
	Before    string
	// About is over what somebody said about themselves, Hints shows in the
	// fields for it. Day writes a birthday, Birthday is one in the calendar.
	About string
	// There is their clock now, Night that it is night there at that time.
	There    string
	Night    func(clock string) string
	Hints    map[string]string
	Day      func(month, day int) string
	Birthday func(name string) string
	// Likely is a guess, Maybe a number that may be somebody else's.
	Likely, Maybe string
	// In is where something was said, a group or a private chat.
	In func(name string) string
	// Them is before what they wrote, You before what the user wrote.
	Them, You string
	// Open is over the matters that are not over.
	Open string
	// With is over how much the two talk, Rest has all that is seldom needed.
	With, Rest string
	// Kept is said by the assistant about a note.
	Kept string
}

func moreOf(form string) func(int) string { return func(n int) string { return fmt.Sprintf(form, n) } }

var recallZh = Recall{
	Title: "印象", Note: "记一条", Hint: "比如：上次一起吃饭坐旁边", More: moreOf("还有 %d 条"), Less: "收起",
	Change: "改", First: "放到最前", Delete: "删掉", Own: "你记的", Gist: "一句话介绍",
	Reach: "联系方式", Whats: map[string]string{"phone": "手机", "email": "邮箱", "birthday": "生日", "company": "公司", "habit": "习惯"}, Copy: "复制", Is: "是对方的", IsNot: "不是", Before: "以前的", Likely: "多半是", Maybe: "可能是",
	In: named("在「%s」"), Them: "对方：", You: "你：", Open: "还没了结", With: "和我", Rest: "更多", Kept: "记下了",
	About: "资料", There: "那边现在", Night: named("对方那边是夜里 %s"), Hints: map[string]string{"birthday": "比如：3月2日", "company": "在哪上班", "habit": "比如：打字，别发语音"}, Day: func(m, d int) string { return fmt.Sprintf("%d月%d日", m, d) }, Birthday: named("%s 生日"),
}

var recallEn = Recall{
	Title: "Impressions", Note: "Add one", Hint: "Such as: sat next to me at dinner", More: moreOf("%d more"), Less: "Show less",
	Change: "Edit", First: "Put first", Delete: "Delete", Own: "your note", Gist: "Who it is, in a sentence",
	Reach: "Contact", Whats: map[string]string{"phone": "Phone", "email": "Email", "birthday": "Birthday", "company": "Company", "habit": "Prefers"}, Copy: "Copy", Is: "It is theirs", IsNot: "It is not", Before: "Earlier", Likely: "Probably", Maybe: "Maybe",
	In: named("in “%s”"), Them: "They: ", You: "You: ", Open: "Still open", With: "You and them", Rest: "More", Kept: "Noted",
	About: "About", There: "Time there", Night: named("%s at night for them"), Hints: map[string]string{"birthday": "Such as: March 2", "company": "Where they work", "habit": "Such as: write, no voice messages"}, Day: func(m, d int) string { return time.Month(m).String() + " " + strconv.Itoa(d) }, Birthday: named("%s's birthday"),
}

var recallJa = Recall{
	Title: "思い出す手がかり", Note: "書き足す", Hint: "例：食事で隣に座った", More: moreOf("あと %d 件"), Less: "閉じる",
	Change: "直す", First: "先頭に置く", Delete: "削除", Own: "あなたの記録", Gist: "ひとことで言うと",
	Reach: "連絡先", Whats: map[string]string{"phone": "電話", "email": "メール", "birthday": "誕生日", "company": "会社", "habit": "連絡の希望"}, Copy: "コピー", Is: "本人のもの", IsNot: "違う", Before: "以前のもの", Likely: "おそらく", Maybe: "未確認",
	In: named("「%s」で"), Them: "相手：", You: "あなた：", Open: "まだ終わっていないこと", With: "あなたとの関係", Rest: "その他", Kept: "記録しました",
	About: "プロフィール", There: "現地時刻", Night: named("相手の現地時刻は夜間の %s"), Hints: map[string]string{"birthday": "例：3月2日", "company": "勤め先", "habit": "例：文字で、ボイスメッセージは避ける"}, Day: func(m, d int) string { return fmt.Sprintf("%d月%d日", m, d) }, Birthday: named("%sさんの誕生日"),
}

var recallEs = Recall{
	Title: "Impresiones", Note: "Añadir una", Hint: "Por ejemplo: cenó a mi lado", More: moreOf("%d más"), Less: "Ver menos",
	Change: "Cambiar", First: "Poner primero", Delete: "Borrar", Own: "nota tuya", Gist: "Quién es, en una frase",
	Reach: "Contacto", Whats: map[string]string{"phone": "Teléfono", "email": "Correo", "birthday": "Cumpleaños", "company": "Empresa", "habit": "Prefiere"}, Copy: "Copiar", Is: "Es suyo", IsNot: "No lo es", Before: "Anterior", Likely: "Probable", Maybe: "Quizá",
	In: named("en «%s»"), Them: "Dijo: ", You: "Tú: ", Open: "Pendiente", With: "Contigo", Rest: "Más", Kept: "Anotado",
	About: "Datos", There: "Hora allí", Night: named("allí es de noche, %s"), Hints: map[string]string{"birthday": "Por ejemplo: 2 de marzo", "company": "Dónde trabaja", "habit": "Por ejemplo: por escrito, sin audios"}, Day: func(m, d int) string { return strconv.Itoa(d) + " de " + monthsEs[m-1] }, Birthday: named("Cumpleaños de %s"),
}

var monthsEs = [...]string{"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"}
