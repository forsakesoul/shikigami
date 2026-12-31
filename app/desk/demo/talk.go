package demo

import (
	"cmp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

// talk is the assistant without an AI: it knows the sentences to tap, and
// anything with the name of a chat in it stops that one, or goes on.
func (d *Service) talk(a desk.Action) error {
	s := &d.s
	list := slices.Clone(s.Talk.Entries)
	s.Talk = &desk.Assist{Entries: list, Aloud: true}
	if a.Do == desk.Say || a.Do == desk.Hear {
		if !slices.ContainsFunc(list, func(e desk.Spoken) bool { return e.ID == a.ID }) {
			s.Talk.Entries = append(list, desk.Spoken{ID: a.ID, From: "mac", Said: a.Text, State: "done", At: d.Now(), Parts: []desk.Outcome{d.answer(a.Text, a.Do == desk.Hear)}})
		}
		return nil
	}
	id, at, _ := strings.Cut(a.ID, ":")
	i := slices.IndexFunc(list, func(e desk.Spoken) bool { return e.ID == id })
	n, err := strconv.Atoi(at)
	if i < 0 || err != nil || n < 0 || n >= len(list[i].Parts) {
		return errGone
	}
	list[i].Parts = slices.Clone(list[i].Parts)
	p := &list[i].Parts[n]
	switch {
	case a.Do == desk.SayUndo && p.Undo == "can":
		p.Undo = "done"
		back := map[string]desk.Verb{"pause": desk.Resume, "resume": desk.Pause, "hold": desk.Cover, "cover": desk.Hold}[p.Act]
		do := desk.Action{Do: back}
		if len(p.Things) > 0 {
			do.ID, do.App = p.Things[0].ID, p.Things[0].App
		}
		return d.apply(do)
	case a.Do == desk.SayNo && p.State == "open":
		p.State = "no"
	case a.Do == desk.SayYes && p.State == "open" && p.Kind == "date":
		p.State = "yes"
		return d.keep(a.Text)
	case a.Do == desk.SayYes && p.State == "open" && p.Kind == "state" && p.Is == "off":
		p.State = "yes"
		list[i].Parts = append(list[i].Parts, desk.Outcome{Kind: "ask", Act: "cover", Things: p.Things, State: "open"})
	case a.Do == desk.SayYes && p.State == "open":
		p.State = "yes"
		x := desk.Whom{}
		if len(p.Things) > 0 {
			x = p.Things[0]
		}
		list[i].Parts = append(list[i].Parts, d.did(p.Act, x))
	case a.Do == desk.SayPick && p.State == "open" && p.Kind == "pick":
		k, err := strconv.Atoi(a.Text)
		if err != nil || k < 1 || k > len(p.Things) {
			return errGone
		}
		p.State, p.Pick = "yes", k
		list[i].Parts = append(list[i].Parts, d.did(p.Act, p.Things[k-1]))
	default:
		return errGone
	}
	return nil
}

// spoken asks first where it would answer for the user from then on.
func (d *Service) spoken(act string, x desk.Whom, aloud bool) desk.Outcome {
	if !aloud {
		return d.did(act, x)
	}
	p := desk.Outcome{Kind: "ask", Act: act, State: "open", Aloud: true}
	if x.ID != "" {
		p.Things = []desk.Whom{x}
	}
	return p
}

func (d *Service) did(act string, x desk.Whom) desk.Outcome {
	p := desk.Outcome{Kind: "did", Act: act, Undo: "can"}
	do := desk.Action{Do: desk.Verb(act)}
	if x.ID != "" {
		p.Things = []desk.Whom{x}
		do.ID, do.App = x.ID, x.App
	}
	if d.apply(do) != nil {
		p.Kind, p.Undo = "failed", ""
	}
	return p
}

func (d *Service) answer(said string, spoken bool) desk.Outcome {
	s := &d.s
	if spoken && slices.Contains([]string{"好的", "确认", "yes", "はい", "sí"}, strings.ToLower(strings.TrimRight(said, "。."))) {
		return desk.Outcome{Kind: "tap"}
	}
	if strings.HasPrefix(said, "明天") {
		x := d.drafted(said, time.Time{})
		return desk.Outcome{Kind: "date", Draft: &x, State: "open"}
	}
	switch slices.Index(words.For(d.lang).Assist.Ask[:], said) {
	case 0:
		p := desk.Outcome{Kind: "waiting"}
		for _, w := range s.Waiting {
			if w.Idle == "" {
				p.Things = append(p.Things, desk.Whom{ID: w.ID, App: w.App, Name: w.Name})
			}
		}
		p.Total = len(p.Things)
		return p
	case 1:
		p := desk.Outcome{Kind: "covered", Paused: s.Paused}
		for _, c := range s.Chats {
			if c.State == desk.Covered || c.State == desk.Stuck {
				if p.Total++; p.Total <= 10 {
					p.Things = append(p.Things, desk.Whom{ID: c.ID, App: c.App, Name: c.Name})
				}
			}
		}
		return p
	case 2:
		return d.did("pause", desk.Whom{})
	case 3:
		return d.spoken("resume", desk.Whom{}, spoken)
	}
	for _, c := range slices.Concat(s.Chats, others(cast[d.lang])) {
		if !strings.Contains(said, c.Name) {
			continue
		}
		x := desk.Whom{ID: c.ID, App: c.App, Name: c.Name}
		if strings.HasSuffix(said, "?") || strings.HasSuffix(said, "？") || strings.HasSuffix(said, "么") || strings.HasSuffix(said, "吗") {
			p := desk.Outcome{Kind: "state", Things: []desk.Whom{x}, Is: string(c.State)}
			if c.State == "" || c.State == desk.Off || c.State == desk.Held {
				p.Is, p.Act, p.State = cmp.Or(p.Is, "off"), "cover", "open"
			}
			return p
		}
		switch c.State {
		case desk.Covered, desk.Stuck, desk.Yours:
			if strings.HasPrefix(said, words.For(d.lang).Cover) {
				return desk.Outcome{Kind: "already", Act: "cover", Things: []desk.Whom{x}}
			}
			return d.did("hold", x)
		case desk.Held:
			return d.spoken("cover", x, spoken)
		}
		return desk.Outcome{Kind: "ask", Act: "cover", Things: []desk.Whom{x}, State: "open"}
	}
	return desk.Outcome{Kind: "unclear"}
}
