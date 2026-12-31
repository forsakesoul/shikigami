package words

// Draft is a new entry of the page of dates, written as one sentence.
type Draft struct {
	New, Hint, Here, Save, Saved, Remind string
	// Turn is the button for the same hour in the other half of the day.
	Turn func(clock string) string
	// Overlaps names what else is there, each in Quote and with And between.
	Overlaps, Quote func(string) string
	And             string
	// Doubts say what keeps it from being saved.
	Doubts map[string]string
	// Into says where it goes: far, mac or list, for what has only a day.
	Into map[string]string
}

var draftZh = Draft{
	Turn: named("改成 %s"), Overlaps: named("和%s重叠"), Quote: named("「%s」"), And: "、",
	New: "新建", Hint: "写一句，比如「明天下午三点和小满过方案」", Here: "写做什么，比如「和小满过方案」", Save: "存下", Saved: "存下了", Remind: "到点提醒我",
	Doubts: map[string]string{"time": "没认出时间，写上哪天几点", "past": "这个时间已经过了", "again": "重复的这里存不了，去日历里建", "far": "太远了，这里只能存半年内的，去日历里建", "day": "说不准是哪一天，写上几月几号", "night": "算出来是夜里，写明几点", "title": "还没写做什么", "failed": "刚才没读出来，再试一次"},
	Into:   map[string]string{"far": "存进飞书的「式神」日历，只有你看得到", "mac": "存进这台 Mac 的「式神」日历", "list": "只有日期，存进「提醒事项」"},
}

var draftEn = Draft{
	Turn: named("Make it %s"), Overlaps: named("Overlaps with %s"), Quote: named("“%s”"), And: ", ",
	New: "New", Hint: "One sentence, such as “Go over the plan with Kit tomorrow at 3pm”", Here: "What it is, such as “Go over the plan with Kit”", Save: "Save", Saved: "Saved", Remind: "Remind me at that time",
	Doubts: map[string]string{"time": "No time found. Write the day and the hour", "past": "That time is over", "again": "What repeats cannot be saved here. Add it in your calendar", "far": "Only the next half year can be saved here. Add it in your calendar", "day": "Which day is meant? Write the date", "night": "That comes out at night. Write the hour", "title": "What is it about?", "failed": "That could not be read. Try again"},
	Into:   map[string]string{"far": "Goes into the Shikigami calendar in Lark, which only you see", "mac": "Goes into the Shikigami calendar on this Mac", "list": "Only a day, so it goes into Reminders"},
}

var draftJa = Draft{
	Turn: named("%s に変える"), Overlaps: named("%sと重なっています"), Quote: named("「%s」"), And: "、",
	New: "新規", Hint: "一文で。例：「明日15時にミナさんと案を確認」", Here: "内容だけ。例：「ミナさんと案を確認」", Save: "保存", Saved: "保存しました", Remind: "時間になったら知らせる",
	Doubts: map[string]string{"time": "日時が分かりません。何日の何時かを書いてください", "past": "その時刻は過ぎています", "again": "繰り返しはここでは保存できません。カレンダーで作成してください", "far": "ここで保存できるのは半年先までです。カレンダーで作成してください", "day": "どの日か分かりません。日付を書いてください", "night": "夜中の時刻になります。何時かを書いてください", "title": "内容を書いてください", "failed": "読み取れませんでした。もう一度お試しください"},
	Into:   map[string]string{"far": "Lark の「式神」カレンダーに保存します。見えるのは自分だけです", "mac": "この Mac の「式神」カレンダーに保存します", "list": "日付だけなので「リマインダー」に保存します"},
}

var draftEs = Draft{
	Turn: named("Cambiar a %s"), Overlaps: named("Coincide con %s"), Quote: named("«%s»"), And: ", ",
	New: "Nueva", Hint: "Una frase, como «Repasar el plan con Kit mañana a las 15:00»", Here: "Qué es, como «Repasar el plan con Kit»", Save: "Guardar", Saved: "Guardada", Remind: "Avisarme a esa hora",
	Doubts: map[string]string{"time": "No hay hora. Escribe el día y la hora", "past": "Esa hora ya pasó", "again": "Lo que se repite no se guarda aquí. Créalo en tu calendario", "far": "Aquí solo cabe el próximo medio año. Créalo en tu calendario", "day": "¿Qué día es? Escribe la fecha", "night": "Sale de noche. Escribe la hora", "title": "¿De qué se trata?", "failed": "No se pudo leer. Prueba otra vez"},
	Into:   map[string]string{"far": "Va al calendario Shikigami de Lark, que solo ves tú", "mac": "Va al calendario Shikigami de este Mac", "list": "Solo tiene día, así que va a Recordatorios"},
}
