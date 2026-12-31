package words

// Calendars is what the app says of the days of colleagues. What stands in them
// is put into words by the service.
type Calendars struct {
	Sub, Today, Whole string
	// Taken is a time without a title.
	Taken string
}

var calendarsZh = Calendars{
	Sub: "只有对方本来就对你开放的，才看得到。有颜色的时段是有安排", Today: "今天",
	Whole: "全天", Taken: "有安排",
}

var calendarsEn = Calendars{
	Sub: "Only what they already let you see. The coloured parts are taken", Today: "Today",
	Whole: "All day", Taken: "Taken",
}

var calendarsJa = Calendars{
	Sub: "相手があなたに公開している範囲だけです。色のついた部分は予定あり", Today: "今日",
	Whole: "終日", Taken: "予定あり",
}

var calendarsEs = Calendars{
	Sub: "Solo lo que ya te dejan ver. Lo coloreado está ocupado", Today: "Hoy",
	Whole: "Todo el día", Taken: "Ocupado",
}
