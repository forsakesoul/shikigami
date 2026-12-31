package words

// NoMore is what the user said no to, so that it is not asked or noted again.
type NoMore struct {
	Title, Back string
	Sub         func(n int) string
	// Says is what one was, by desk.NoMore.Kind.
	Says map[string]func(name, other string) string
	// Old are so many from before the names were kept.
	Old func(n int) string
}

var noMoreZh = NoMore{
	Title: "不再问的", Back: "放回来", Sub: numbered("你说过不对或不用记的，", " 条"),
	Says: map[string]func(name, other string) string{
		"two":   func(a, b string) string { return a + " 和 " + b + " 不是同一个人" },
		"gone":  func(a, _ string) string { return "不记 " + a },
		"heard": func(a, by string) string { return "不记听说的 " + a + about(by, "，来自 ", "") },
		"boss":  func(a, b string) string { return a + " 的上级是不是 " + b + "，不清楚" },
		"nick":  func(a, _ string) string { return "「" + a + "」不是问过的那几个人" },
	},
	Old: numbered("还有 ", " 条是以前的，没存名字，列不出来"),
}

var noMoreEn = NoMore{
	Title: "Not asked again", Back: "Put back", Sub: numbered("What you said no to: ", ""),
	Says: map[string]func(name, other string) string{
		"two":   func(a, b string) string { return a + " and " + b + " are two people" },
		"gone":  func(a, _ string) string { return a + " is not noted" },
		"heard": func(a, by string) string { return a + ", only heard about, is not noted" + about(by, " (from ", ")") },
		"boss":  func(a, b string) string { return "Not sure whether " + a + " reports to " + b },
		"nick":  func(a, _ string) string { return "“" + a + "” is none of those asked about" },
	},
	Old: numbered("Older ones without a name, which cannot be listed: ", ""),
}

var noMoreJa = NoMore{
	Title: "もう確認しないもの", Back: "元に戻す", Sub: numbered("違う、または記録しないと答えたもの：", " 件"),
	Says: map[string]func(name, other string) string{
		"two":  func(a, b string) string { return a + " と " + b + " は別の人" },
		"gone": func(a, _ string) string { return a + " は記録しない" },
		"heard": func(a, by string) string {
			return "話に聞いた " + a + " は記録しない" + about(by, "（", " から）")
		},
		"boss": func(a, b string) string { return a + " の上司が " + b + " かどうかは不明" },
		"nick": func(a, _ string) string { return "「" + a + "」は確認した人たちのことではない" },
	},
	Old: numbered("以前のもので名前がなく、表示できないもの：", " 件"),
}

var noMoreEs = NoMore{
	Title: "Lo que ya no se pregunta", Back: "Recuperar", Sub: numbered("A lo que dijiste que no: ", ""),
	Says: map[string]func(name, other string) string{
		"two":  func(a, b string) string { return a + " y " + b + " son dos personas" },
		"gone": func(a, _ string) string { return "No se anota a " + a },
		"heard": func(a, by string) string {
			return "No se anota a " + a + ", de quien solo oíste hablar" + about(by, " (por ", ")")
		},
		"boss": func(a, b string) string { return "No se sabe si " + b + " es responsable de " + a },
		"nick": func(a, _ string) string { return "«" + a + "» no es nadie de los propuestos" },
	},
	Old: numbered("Anteriores sin nombre, que no se pueden mostrar: ", ""),
}

func about(x, before, after string) string {
	if x == "" {
		return ""
	}
	return before + x + after
}
