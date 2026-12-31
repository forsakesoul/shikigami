package demo

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// spoken is the last word of each chat, and the matters in two of them.
var spoken = map[string]names{
	"zh-Hans": {"c1": "换成有线网以后好了，Wi-Fi 还没试", "c2": "退款那几笔要单独列吗", "c3": "回归测试在跑，中午前给结果", "c4": "合同收到了，我看完回你", "c5": "新图标放在文件夹里了", "c6": "周六几点到？", "c7": "首页那版定了吗", "c8": "超时时间改成 30 秒了", "c9": "好的，谢谢", "c10": "样品周三寄出", "c11": "今天吃面",
		"who": "阿木", "t1": "登录超时", "t2": "对账口径", "ask": "导出按月还是按周？"},
	"en": {"c1": "Fine on the cable, Wi-Fi not tried yet", "c2": "Should the refunds be listed apart?", "c3": "Tests are running, results before noon", "c4": "Got the contract, I'll read it and get back to you", "c5": "The new icons are in the folder", "c6": "What time on Saturday?", "c7": "Is the home page settled?", "c8": "The timeout is 30 seconds now", "c9": "Great, thank you", "c10": "Samples go out on Wednesday", "c11": "Noodles today",
		"who": "Priya", "t1": "Sign-in times out", "t2": "Counting refunds", "ask": "Export by month or by week?"},
	"ja": {"c1": "有線にしたら直りました。Wi-Fi はまだです", "c2": "返金の分は別に並べますか", "c3": "テスト中です。昼前に結果を出します", "c4": "契約書を受け取りました。確認して返信します", "c5": "新しいアイコンをフォルダーに入れました", "c6": "土曜は何時に着く？", "c7": "トップページは決まりましたか", "c8": "タイムアウトを 30 秒にしました", "c9": "ありがとうございます", "c10": "サンプルは水曜に発送します", "c11": "今日はラーメン",
		"who": "みお", "t1": "ログインのタイムアウト", "t2": "照合の基準", "ask": "書き出しは月ごと、それとも週ごと？"},
	"es": {"c1": "Por cable va bien, falta probar el Wi-Fi", "c2": "¿Pongo aparte los reembolsos?", "c3": "Pruebas en marcha, resultados antes de las doce", "c4": "Recibí el contrato, lo leo y te digo", "c5": "Los iconos nuevos están en la carpeta", "c6": "¿A qué hora el sábado?", "c7": "¿Está decidida la portada?", "c8": "El límite ya es de 30 segundos", "c9": "Perfecto, gracias", "c10": "Las muestras salen el miércoles", "c11": "Hoy, pasta",
		"who": "Lucía", "t1": "Caduca el inicio de sesión", "t2": "Cómo contar reembolsos", "ask": "¿Exportar por mes o por semana?"},
}

// manned says who answers in each chat.
func manned(s *desk.Snapshot, now time.Time, lang string) {
	by, w := map[string]string{"c1": desk.OnCall, "c2": "s1", "c3": "s2", "c4": desk.OnCall, "c5": desk.OnCall, "c6": desk.OnCall, "c7": desk.OnCall, "c8": "s4", "c9": desk.OnCall}, spoken[lang]
	for i := range s.Chats {
		c := &s.Chats[i]
		c.By = by[c.ID]
		if c.ID == "c1" {
			c.Things = []desk.Affair{{ID: "t1", Session: "s2", Title: w["t1"], Waits: "them", Since: now.Add(-20 * time.Minute)}, {ID: "t2", Session: "s1", Title: w["t2"], Waits: "us", Since: now.Add(-9 * time.Minute)}}
		}
	}
}

// crew are the sessions that run.
func (d *Service) crew() []desk.Hand {
	out := []desk.Hand{}
	for _, x := range d.past {
		if x.State != desk.Closed && !scripts[x.ID] {
			h := desk.Hand{ID: x.ID, Name: x.Name, Project: x.Project, State: x.State}
			if x.State == desk.Waiting {
				h.Asks = spoken[d.lang]["ask"]
			}
			out = append(out, h)
		}
	}
	return out
}

func (d *Service) Said(ctx context.Context, of []desk.Chat) ([]desk.LastWord, error) {
	if err := d.wait(ctx); err != nil {
		return nil, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	w, out := spoken[d.lang], make([]desk.LastWord, len(of))
	for i, c := range of {
		out[i].App, out[i].ID = c.App, c.ID
		x := d.chat(c.ID)
		if x == nil || w[c.ID] == "" {
			continue
		}
		last := &out[i].Last
		*last = new(struct {
			From string
			Mine bool
			Text string
			Type string
			At   time.Time
		})
		(*last).Text, (*last).Type, (*last).At, (*last).Mine = w[c.ID], "text", x.Last, c.ID == "c3" || c.ID == "c4" || c.ID == "c8"
		if x.Scope == desk.Group && !(*last).Mine {
			(*last).From = w["who"]
		}
	}
	return out, nil
}

// Give moves at once, but for a session that works.
func (d *Service) Give(ctx context.Context, a desk.Action) (desk.Gave, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Gave{}, err
	}
	d.mu.Lock()
	g, err := d.give(a, a.Do == desk.GiveNow)
	d.mu.Unlock()
	if err == nil && g.Ask == nil {
		d.changed()
	}
	return g, err
}

func (d *Service) give(a desk.Action, now bool) (g desk.Gave, err error) {
	c, at := (*desk.Chat)(nil), -1
	for i := range d.s.Chats {
		x := &d.s.Chats[i]
		if a.Do == desk.GiveThing || a.Tag == "thing" {
			if at = slices.IndexFunc(x.Things, func(t desk.Affair) bool { return t.ID == a.ID }); at >= 0 {
				c = x
				break
			}
		} else if x.ID == a.ID {
			c = x
		}
	}
	if c == nil {
		return g, errGone
	}
	c.Things = slices.Clone(c.Things)
	by, going := &c.By, &c.Giving
	if at >= 0 {
		by, going = &c.Things[at].Session, &c.Things[at].Giving
	}
	to := a.Text
	if a.Do == desk.GiveNow {
		if *going == nil {
			return g, errGone
		}
		to = (*going).To
	}
	g.From = *by
	if to == desk.OnCall && c.State == desk.Off && !now {
		d.n++
		id := fmt.Sprint("q", d.n)
		d.questions[id] = asked{desk.Action{Do: desk.Cover, ID: c.ID, App: c.App}, d.Now()}
		g.Ask = &desk.Question{ID: id, Action: a, Why: "cover"}
		return g, nil
	}
	session := func(id string) *desk.Thread {
		for i := range d.past {
			if d.past[i].ID == id && d.past[i].State != desk.Closed {
				return &d.past[i]
			}
		}
		return nil
	}
	if to == desk.NewHand {
		d.n++
		to = fmt.Sprint("n", d.n)
		d.past = append(d.past, desk.Thread{ID: to, Name: c.Name, Agent: "claude", State: desk.Idle, Last: d.Now(), In: "Rex"})
	}
	x := session(to)
	if x == nil && to != desk.OnCall && to != "" {
		return g, errGone
	}
	if was := session(*by); was != nil && was.State == desk.Working && !now {
		*going, g.Later = &desk.Giving{To: to, State: "after"}, true
		return g, nil
	}
	*by, *going = to, nil
	if at < 0 {
		c.State, c.Reason, c.Followed, c.Session, c.SessionName = desk.Covered, "", x != nil, desk.Idle, ""
		if x != nil {
			c.Session, c.SessionName = x.State, x.Name
		} else if to == "" {
			c.State = desk.Off
		}
	}
	return g, nil
}
