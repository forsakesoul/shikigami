package demo

import "github.com/leeguooooo/shikigami/app/desk"

var learntRules = map[string]string{
	"zh-Hans": "一条不超过 15 个字，说不完就分两三条\n不用句号，答应的事只回「行」「可以」",
	"en":      "Under eight words, a second line for more\nNo full stops, a plain “ok” for yes",
	"ja":      "一文は短く、足りなければ 2、3 通に分ける\n句点なし、承諾は「いいよ」だけ",
	"es":      "Menos de ocho palabras, y otra línea si hace falta\nSin punto final; para decir que sí, «vale»",
}

// learnt is what comes of learning from a chat, all made up.
func learnt(lang string) *desk.VoiceStudy {
	l := map[string]desk.VoiceStudy{
		"zh-Hans": {Usual: 7, Tries: []desk.VoiceTry{
			{Q: "下雨还骑吗", Now: "如果明天下雨的话，建议大家改期，具体可以看早上的天气情况再决定。", Then: "看早上\n下大了就改周日", Was: "下雨就算了\n周日再说"},
			{Q: "路线发一下", Now: "好的，路线我稍后整理好发到群里，大家注意查收。", Then: "滨江那条\n晚点发群里", Was: "还是滨江那条"},
			{Q: "新手能跟上吗", Now: "可以的，我们全程速度不快，中途也会安排休息，新手完全没有问题。", Then: "能\n骑得慢 中间歇两次", Was: "能跟上 不快的"},
		}, Examples: []string{"明天几点集合 → 七点半 / 桥头见", "要带备胎吗 → 带一条吧 / 上次就扎了", "谁有打气筒 → 我有"}},
		"en": {Usual: 19, Tries: []desk.VoiceTry{
			{Q: "Still riding if it rains?", Now: "If it rains tomorrow, I would suggest that we move the ride. Let us decide in the morning.", Then: "see in the morning\nif it pours, sunday", Was: "nah not in the rain\nsunday then"},
			{Q: "Can you send the route?", Now: "Sure, I will put the route together and share it with everyone shortly.", Then: "the river one\nsending it later", Was: "same as last time, the river"},
			{Q: "OK for beginners?", Now: "Absolutely, we keep an easy pace with several breaks, so beginners will be just fine.", Then: "yep\nslow pace, two breaks", Was: "yes it's slow"},
		}, Examples: []string{"What time do we meet → half seven / at the bridge", "Should I bring a spare → yeah bring one", "Who has a pump → me"}},
		"ja": {Usual: 8, Tries: []desk.VoiceTry{
			{Q: "雨でも走る？", Now: "明日雨の場合は延期をおすすめします。朝の天気を見て決めましょう。", Then: "朝見て決めよ\n強かったら日曜", Was: "雨ならやめとこ\n日曜で"},
			{Q: "ルート送って", Now: "承知しました。ルートをまとめて、後ほどグループに共有いたします。", Then: "川沿いのやつ\nあとで送る", Was: "前と同じ川沿い"},
			{Q: "初心者でも大丈夫？", Now: "はい、ゆっくりしたペースで休憩も取りますので、初心者の方でも問題ありません。", Then: "大丈夫\nゆっくりだし休憩 2 回", Was: "いける、遅いよ"},
		}, Examples: []string{"何時集合？ → 7 時半 / 橋のところで", "予備チューブいる？ → 1 本あると安心", "空気入れある人？ → あるよ"}},
		"es": {Usual: 21, Tries: []desk.VoiceTry{
			{Q: "¿Salimos si llueve?", Now: "Si mañana llueve, sugiero cambiar la fecha. Podemos decidirlo por la mañana según el tiempo.", Then: "lo vemos por la mañana\nsi cae mucho, domingo", Was: "con lluvia no\nmejor el domingo"},
			{Q: "¿Pasas la ruta?", Now: "Claro, preparo la ruta y la comparto con todos en breve.", Then: "la del río\nluego la mando", Was: "la del río, como siempre"},
			{Q: "¿Vale para principiantes?", Now: "Por supuesto, vamos a un ritmo tranquilo y con descansos, así que no habrá problema.", Then: "sí\nvamos lento, dos paradas", Was: "sí, vamos despacio"},
		}, Examples: []string{"¿A qué hora? → siete y media / en el puente", "¿Llevo recambio? → sí, lleva uno", "¿Quién tiene bomba? → yo"}},
	}[lang]
	l.State, l.Days, l.N, l.Turn = "ready", 30, 214, 3
	return &l
}
