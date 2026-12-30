package demo

import (
	"slices"
	"strconv"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Fronted is what it looks like when people ask in a group, for tests and
// pictures. All of it is made up.
func Fronted(now time.Time) *desk.Front {
	ago := func(m int) time.Time { return now.Add(-time.Duration(m) * time.Minute) }
	line := func(id, text string, m int) []desk.RelayLine {
		return []desk.RelayLine{{ID: id, Text: text, At: ago(m)}}
	}
	return &desk.Front{
		Connected: true, Bot: "@otter_desk_bot", Looked: now, Used: 4, Cap: 100, Caps: []int{20, 50, 100, 200, 500},
		Level: "me", Files: []desk.FrontFile{{Path: "/Users/nora/otter/answers.md"}}, Repo: "example/otter",
		Groups: []desk.FrontGroup{{ID: "fg1", Name: "Otter users", On: true, All: true}, {ID: "fg2", Name: "Otter testers"}},
		Items: []desk.FrontItem{
			{ID: "fi1", Group: "Otter users", From: "Karl", At: ago(12), State: "open", Draft: "Which version do you have?", Marked: "🤖 Which version do you have?", Basis: []string{"When it closes by itself", "docs/files.md"}, Lines: line("m1", "It closes when I open a file", 12)},
			{ID: "fi2", Group: "Otter users", From: "Mara", At: ago(6), State: "open", Why: "owner", Lines: line("m2", "Can I get my money back?", 6)},
			{ID: "fi3", Group: "Otter users", From: "Lin", At: ago(1), State: "open", Drafting: true, Lines: line("m3", "Does it run on Linux?", 1)},
			{ID: "fi4", Group: "Otter users", From: "Noor", At: ago(50), State: "sent", Said: "Yes, I am a bot. An AI drafts the answers.", SaidAt: ago(45), Back: true, Auto: true, Lines: line("m4", "Are you a bot?", 50)},
		},
	}
}

func offFront() *desk.Front {
	return &desk.Front{Level: "me", Cap: 100, Caps: []int{20, 50, 100, 200, 500}}
}

func cloneFront(x *desk.Front) *desk.Front {
	if x == nil {
		return nil
	}
	c := *x
	c.Groups, c.Items, c.Files = slices.Clone(x.Groups), slices.Clone(x.Items), slices.Clone(x.Files)
	return &c
}

// front carries out what is about the front desk. Nothing is sent.
func (d *Service) front(a desk.Action) error {
	x := d.s.Front
	group := slices.IndexFunc(x.Groups, func(g desk.FrontGroup) bool { return g.ID == a.ID })
	item := slices.IndexFunc(x.Items, func(i desk.FrontItem) bool { return i.ID == a.ID })
	switch a.Do {
	case desk.FrontPause, desk.FrontResume:
		x.Paused = a.Do == desk.FrontPause
	case desk.FrontCap:
		x.Cap, _ = strconv.Atoi(a.Text)
	case desk.FrontLevel:
		x.Level = a.Text
	case desk.FrontFileAdd:
		x.Files = append(x.Files, desk.FrontFile{Path: a.Text})
	case desk.FrontFileOff:
		x.Files = slices.DeleteFunc(x.Files, func(f desk.FrontFile) bool { return f.Path == a.Text })
	case desk.FrontRepo:
		x.Repo = a.Text
	case desk.FrontCover, desk.FrontUncover:
		if group < 0 {
			return errGone
		}
		x.Groups[group].On = a.Do == desk.FrontCover
	default:
		if item < 0 {
			return errGone
		}
		i := &x.Items[item]
		switch a.Do {
		case desk.FrontAgain:
			i.Draft, i.Marked, i.Why, i.Drafting = "", "", "", true
		case desk.FrontDone:
			x.Items = slices.Delete(x.Items, item, item+1)
		case desk.FrontSend:
			i.State, i.Said, i.SaidAt, i.Back, i.Drafting, i.Why = "sent", a.Text, d.Now(), true, false, ""
			if a.Text == i.Draft {
				i.Said = i.Marked
			}
		case desk.FrontBack:
			i.State, i.Back = "back", false
		}
	}
	return nil
}
