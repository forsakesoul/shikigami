package words

// Pron is the part of a person's card that says whether to write he or she
// when somebody is mentioned.
type Pron struct {
	// Seen tells where it is from: messages the user typed.
	Label, Seen string
	Names       map[string]string
}

var pronZh = Pron{Label: "提到时用", Seen: "从你发的消息里看到", Names: map[string]string{"he": "他", "she": "她", "they": "不指定"}}

var pronEn = Pron{Label: "Mention as", Seen: "Seen in messages you wrote", Names: map[string]string{"he": "he", "she": "she", "they": "they"}}

var pronJa = Pron{Label: "話に出すとき", Seen: "あなたが送ったメッセージから", Names: map[string]string{"he": "彼", "she": "彼女", "they": "指定しない"}}

var pronEs = Pron{Label: "Al mencionar", Seen: "Visto en mensajes tuyos", Names: map[string]string{"he": "él", "she": "ella", "they": "sin especificar"}}
