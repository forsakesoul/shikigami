package words

import "strings"

// Same is for a yes to a kind of work: the button at a request, the question
// before it, and the row in the list of what is allowed.
type Same struct {
	Give, Title, Sub, Project, Work, Now string
	Days                                 [3]string
	Yes, Never, Done                     string
	Row                                  string
	Under                                func(work string) string
	// Prove stands in the panel of the system for Touch ID, after "Shikigami is
	// trying to". NotYou: there was no proof.
	Prove  func(project, work string) string
	NotYou string
}

var sameZh = Same{
	Give: "这类事今天都同意…", Title: "这类事都同意？",
	Sub:     "这个项目里的会话都能用，每次都会记下来。删数据、花钱、给权限、动密钥，还有别的撤不回的事，仍然每次问你。随时能收回。",
	Project: "项目", Work: "哪类事，可以改窄", Now: "这次要做的，也会一起同意",
	Days: [3]string{"今天", "3 天", "7 天"}, Yes: "都同意", Never: "删除、花钱、权限和密钥不能这样同意，只能每次问你。请把这部分从上面去掉。", Done: "已同意，会话会接着做",
	Row: "同类的事不再问", Under: func(x string) string { return "按你同意过的「" + x + "」" },
	Prove: func(project, work string) string {
		return "同意「" + short(project) + "」里的这类事：" + short(work)
	},
	NotYou: "没有确认是你本人，所以没有同意。请再点一次，用触控 ID 或这台 Mac 的密码确认。",
}

var sameEn = Same{
	Give: "Agree to all like it today…", Title: "Agree to all work like this?",
	Sub:     "Every session in this project can use it, and each use is noted. Deleting, spending, access, keys and whatever else cannot be undone still come to you each time. You can take it back at any time.",
	Project: "Project", Work: "What kind of work. You can make it narrower", Now: "What it does now, agreed to as well",
	Days: [3]string{"Today", "3 days", "7 days"}, Yes: "Agree to all", Never: "Deleting, spending, access and keys cannot be agreed to like this. Take that part out above.", Done: "Agreed. The session goes on",
	Row: "No more questions about the same work", Under: func(x string) string { return "Under your yes to “" + x + "”" },
	Prove: func(project, work string) string {
		return "agree to all work like this in “" + short(project) + "”: " + short(work)
	},
	NotYou: "Not agreed: it was not confirmed that it is you. Try again, with Touch ID or the password of this Mac.",
}

var sameJa = Same{
	Give: "同じ種類は今日すべて承認…", Title: "同じ種類の作業をすべて承認しますか？",
	Sub:     "このプロジェクトのすべてのセッションが使え、使うたびに記録します。削除、支払い、権限、鍵など、元に戻せないことは、これまでどおり毎回確認します。いつでも取り消せます。",
	Project: "プロジェクト", Work: "対象の作業（狭く書き直せます）", Now: "今回の作業（あわせて承認します）",
	Days: [3]string{"今日", "3 日", "7 日"}, Yes: "すべて承認", Never: "削除、支払い、権限、鍵はまとめて承認できません。上の文からその部分を外してください。", Done: "承認しました。セッションが続けます",
	Row: "同じ種類の作業は確認しない", Under: func(x string) string { return "承認済みの「" + x + "」による" },
	Prove: func(project, work string) string {
		return "「" + short(project) + "」で同じ種類の作業を承認: " + short(work)
	},
	NotYou: "本人確認ができなかったため、承認していません。もう一度押して、Touch ID かこの Mac のパスワードで確認してください。",
}

var sameEs = Same{
	Give: "Aceptar todo lo parecido hoy…", Title: "¿Aceptar todo el trabajo de este tipo?",
	Sub:     "Lo pueden usar todas las sesiones de este proyecto y cada uso queda anotado. Borrar, gastar, dar accesos, tocar claves y todo lo que no se puede deshacer se te sigue preguntando cada vez. Puedes retirarlo cuando quieras.",
	Project: "Proyecto", Work: "Qué tipo de trabajo. Puedes acotarlo", Now: "Lo que hace ahora, que también aceptas",
	Days: [3]string{"Hoy", "3 días", "7 días"}, Yes: "Aceptar todo", Never: "Borrar, gastar, los accesos y las claves no se pueden aceptar así. Quita esa parte de arriba.", Done: "Aceptado. La sesión sigue adelante",
	Row: "Sin más preguntas sobre el mismo trabajo", Under: func(x string) string { return "Según tu sí a «" + x + "»" },
	Prove: func(project, work string) string {
		return "aceptar en «" + short(project) + "» todo el trabajo de este tipo: " + short(work)
	},
	NotYou: "No se aceptó, porque no se confirmó que eres tú. Inténtalo de nuevo con Touch ID o la contraseña de este Mac.",
}

// short is so much of it as the panel of the system has room for.
func short(x string) string {
	x = strings.Join(strings.Fields(x), " ")
	if r := []rune(x); len(r) > 80 {
		return string(r[:79]) + "…"
	}
	return x
}
