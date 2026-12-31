package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

type letter struct{ who, subject, what, why, draft string }

// letters are the mails that the round finds: one that waits for an answer,
// one with a date, one that was overlooked, and one whose text was withheld.
var letters = map[string][4]letter{
	"zh-Hans": {
		{"诺拉", "报价单的数量", "要确认报价单里的数量", "已经问了第二次，还没人回", "数量我看过了，按 […] 件来。报价单请更新后再发我一份。"},
		{"场地办公室", "十月场地合同", "签好合同并寄回", "过了日期场地就不留了", ""},
		{"旅行社", "改签说明", "选一个新的出发时间", "三天前的信，还没打开过", ""},
		{"云主机", "访问密钥要换了", "旧密钥停用前换成新的", "标题里写了停用日期", ""},
	},
	"en": {
		{"Nora", "Quantities in the quote", "Confirm the quantities in the quote", "Asked a second time, nobody answered", "I went through the quantities, please make it […]. Could you send me the updated quote?"},
		{"Venue office", "October venue contract", "Sign the contract and send it back", "The venue is only held until that day", ""},
		{"Travel desk", "Your changed booking", "Choose a new departure time", "Three days old and never opened", ""},
		{"Cloud host", "Your access key expires", "Replace the old key before it stops", "The subject names a date", ""},
	},
	"ja": {
		{"ノラ", "見積書の数量", "見積書の数量を確認する", "二度目の問い合わせで、まだ返信がない", "数量を確認しました。[…] 個でお願いします。更新した見積書をお送りください。"},
		{"会場事務局", "10 月の会場契約", "契約書に署名して返送する", "期日を過ぎると会場の確保が切れる", ""},
		{"旅行デスク", "予約変更のご案内", "新しい出発時刻を選ぶ", "三日前のメールで、まだ開いていない", ""},
		{"クラウドホスト", "アクセスキーの期限", "停止前に新しいキーへ替える", "件名に期日がある", ""},
	},
	"es": {
		{"Nora", "Cantidades del presupuesto", "Confirmar las cantidades del presupuesto", "Lo pregunta por segunda vez y nadie respondió", "Revisé las cantidades, que sean […]. ¿Me envías el presupuesto actualizado?"},
		{"Oficina del local", "Contrato del local de octubre", "Firmar el contrato y devolverlo", "Solo guardan el local hasta ese día", ""},
		{"Agencia de viajes", "Cambio de tu reserva", "Elegir otra hora de salida", "Es de hace tres días y sigue sin abrir", ""},
		{"Servidor en la nube", "Tu clave de acceso caduca", "Cambiar la clave antes de que deje de servir", "El asunto indica una fecha", ""},
	},
}

// matters names what the second and third mail have in common.
var matters = map[string]string{"zh-Hans": "十月活动", "en": "October event", "ja": "10 月のイベント", "es": "Evento de octubre"}

const mailbox = "me@example.com"

func findings(now time.Time, lang string) []desk.Finding {
	ago := func(h int) time.Time { return now.Add(-time.Duration(h) * time.Hour) }
	in := func(days int) string { return now.AddDate(0, 0, days).Format(time.DateOnly) }
	out := []desk.Finding{
		{ID: "r1", Address: "nora@example.com", At: ago(3), Kind: "reply"},
		{ID: "r2", Address: "venue@example.org", At: ago(26), Kind: "due", Due: in(3)},
		{ID: "r3", Address: "desk@example.net", At: ago(75), Kind: "missed"},
		{ID: "r4", Address: "keys@example.net", At: ago(50), Kind: "due", Due: in(9), Withheld: true},
	}
	for i, l := range letters[lang] {
		x := &out[i]
		x.Gmail, x.CanNote = true, x.Due != ""
		x.Who, x.Subject, x.What, x.Why, x.Draft, x.Account = l.who, l.subject, l.what, l.why, l.draft, mailbox
	}
	for i := 1; i <= 2; i++ {
		out[i].Group, out[i].GroupName = "r2", matters[lang]
	}
	return out
}

func round(scene Scene, now time.Time, lang string) *desk.Round {
	r := &desk.Round{Days: 7, Work: true, Joins: true, Boxes: []string{mailbox}}
	switch scene {
	case Empty:
	case Trial:
		r.Running, r.Done, r.Total = true, 40, 96
	case Offline:
		r.Trouble = "quota"
	default:
		r.Last, r.Read, r.Withheld, r.Items = now.Add(-12*time.Minute), 96, 3, findings(now, lang)
	}
	return r
}

func cloneRound(r *desk.Round) *desk.Round {
	if r == nil {
		return nil
	}
	c := *r
	c.Unread, c.Items, c.Boxes = slices.Clone(r.Unread), slices.Clone(r.Items), slices.Clone(r.Boxes)
	return &c
}

// goThrough finds the mails after a while. The first time finds them all,
// later ones nothing new.
func (d *Service) goThrough() {
	r := d.s.Mail.Round
	if r.Running {
		return
	}
	first := r.Last.IsZero()
	r.Running, r.Done, r.Total, r.Trouble, r.Stopped = true, 0, 0, "", false
	time.AfterFunc(12*d.Delay, func() {
		d.mu.Lock()
		// Stopped, or another scene by now.
		on := d.s.Mail != nil && d.s.Mail.Round == r && r.Running
		if on {
			r.Running, r.Last, r.Read, r.Withheld = false, d.Now(), 0, 0
			if first {
				r.Read, r.Withheld, r.Items = 96, 3, findings(d.Now(), d.lang)
			}
		}
		d.mu.Unlock()
		if on {
			d.changed()
		}
	})
}
