package demo

import (
	"context"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// ends is what became of the last messages: why c5 got no answer, what they
// want in c6, what was said in c5 before, and the question and answer in c4.
var ends = map[string]names{
	"zh-Hans": {"c5": "只是告诉你一声", "c6": "问周六几点到", "q": "图标我今天改完", "sent": "合同收到了，我看完回你", "ask": "合同收到了吗？"},
	"en":      {"c5": "Only letting you know", "c6": "Asks what time on Saturday", "q": "I'll finish the icons today", "sent": "Got the contract, I'll read it and get back to you", "ask": "Did the contract arrive?"},
	"ja":      {"c5": "お知らせのみです", "c6": "土曜の到着時刻を聞いています", "q": "アイコンは今日仕上げます", "sent": "契約書を受け取りました。確認して返信します", "ask": "契約書は届きましたか？"},
	"es":      {"c5": "Solo te avisa", "c6": "Pregunta a qué hora el sábado", "q": "Hoy termino los iconos", "sent": "Recibí el contrato, lo leo y te digo", "ask": "¿Llegó el contrato?"},
}

func endings(s *desk.Snapshot, lang string) {
	n := ends[lang]
	for i := range s.Chats {
		c := &s.Chats[i]
		switch c.ID {
		case "c4":
			c.Ending = &desk.Ending{Is: desk.EndSent, At: c.Last}
		case "c5":
			c.Ending = &desk.Ending{Is: desk.EndQuiet, Text: n["c5"], At: c.Last}
		case "c6":
			c.Ending = &desk.Ending{Is: desk.EndYou, Why: desk.ReasonOpen, Text: n["c6"], At: c.Last}
		case "c7":
			c.Ending = &desk.Ending{Is: desk.EndTrouble, Why: desk.ReasonUnread, At: c.Last}
		}
	}
}

func (d *Service) Steps(ctx context.Context, of desk.Chat) ([]desk.Trace, error) {
	if err := d.wait(ctx); err != nil {
		return nil, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	n, w, c := ends[d.lang], spoken[d.lang], d.chat(of.ID)
	if c == nil || c.Ending == nil {
		return nil, nil
	}
	e := c.Ending
	at := func(m int) time.Time { return e.At.Add(time.Duration(m) * time.Minute) }
	end := desk.Trace{Is: e.Is, Why: e.Why, Text: e.Text, At: e.At}
	said := func(text string, m int) desk.Trace {
		return desk.Trace{Is: desk.StepSaid, From: c.Name, Text: text, Type: "text", At: at(m)}
	}
	began := desk.Trace{Is: desk.EndWrite, At: at(-1)}
	switch c.ID {
	case "c4":
		end.Text = n["sent"]
		return []desk.Trace{said(n["ask"], -1), began, end}, nil
	case "c5":
		return []desk.Trace{said(n["q"], -3), said(w["c5"], -1), began, end}, nil
	case "c7":
		return []desk.Trace{{Is: desk.StepSaid, From: w["who"], Type: "image", At: at(-1)}, end}, nil
	}
	return []desk.Trace{said(w[c.ID], -1), began, end}, nil
}
