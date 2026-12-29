package words

// Away is the user's own leave and what happened in it.
type Away struct {
	Now, End, Back, Seen, Begun, NotBegun, Change, Yes, No, Undo string
	Decided                                                      func(who string) string
	More                                                         func(n int) string
}

var awayZh = Away{
	Now: "你在休假", End: "结束休假", Back: "休假这几天", Seen: "看过了", Begun: "已动手", NotBegun: "还没动手", Change: "改成不同意", Yes: "同意了", No: "没同意", Undo: "怎么撤回",
	Decided: named("%s 替你定的"), More: oneOrMany("还有 1 件", "还有 %d 件"),
}

var awayEn = Away{
	Now: "Your leave", End: "End leave", Back: "While you were away", Seen: "Seen", Begun: "begun", NotBegun: "not begun", Change: "Change to no", Yes: "said yes", No: "said no", Undo: "To undo",
	Decided: named("%s decided for you"), More: oneOrMany("1 more", "%d more"),
}

var awayJa = Away{
	Now: "あなたの休暇", End: "休暇を終える", Back: "休暇中のこと", Seen: "確認した", Begun: "着手済み", NotBegun: "未着手", Change: "却下に変える", Yes: "承認", No: "却下", Undo: "戻し方",
	Decided: named("%s さんが代わりに決定"), More: oneOrMany("ほか 1 件", "ほか %d 件"),
}

var awayEs = Away{
	Now: "Tus vacaciones", End: "Terminar vacaciones", Back: "Mientras no estabas", Seen: "Visto", Begun: "ya empezó", NotBegun: "sin empezar", Change: "Cambiar a no", Yes: "dijo que sí", No: "dijo que no", Undo: "Para deshacer",
	Decided: named("%s decidió por ti"), More: oneOrMany("1 más", "%d más"),
}
