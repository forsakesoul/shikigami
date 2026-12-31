package view

import (
	"cmp"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// roomful is a group of the page, and how many of its people are known.
type roomful struct {
	desk.Room
	n int
}

// allRooms are the groups with a name, those with the most people first.
func (w *webbing) allRooms() (out []roomful) {
	at := map[string]int{}
	for _, k := range w.web().People {
		for _, r := range k.Rooms {
			if r.Name == "" {
				continue
			}
			i, ok := at[r.Chat]
			if !ok {
				i = len(out)
				at[r.Chat] = i
				out = append(out, roomful{Room: r})
			}
			out[i].n++
		}
	}
	slices.SortFunc(out, func(a, b roomful) int {
		return cmp.Or(b.n-a.n, strings.Compare(a.Name, b.Name), strings.Compare(a.Chat, b.Chat))
	})
	return out
}

// byRoom picks one group, for the graph and the list.
func (w *webbing) byRoom() {
	ui.DynamicOn(func() string {
		var b strings.Builder
		for _, r := range w.allRooms() {
			b.WriteString(r.Chat + "\x00" + r.Name + "\x00" + itoa(r.n) + "\x00")
		}
		return b.String()
	}, func(string) {
		ids, names := []string{""}, map[string]string{"": w.T.Hide.AllRooms}
		for _, r := range ui.Untrack(w.allRooms) {
			ids = append(ids, r.Chat)
			names[r.Chat] = r.Name + " · " + itoa(r.n)
		}
		if names[w.room.Peek()] == "" {
			w.room.Set("")
		}
		if len(ids) > 1 {
			ui.SelectNamed(w.room, ids, func(id string) string { return names[id] }).Label(w.T.Hide.ByRoom).Style(s.Width(170))
		}
	})
}

// toRoom shows everybody of a group.
func (w *webbing) toRoom(chat string) {
	w.circle.Set(0)
	w.room.Set(chat)
}

func (w *webbing) inRoom(k desk.Known) bool {
	chat := w.room.Get()
	return chat == "" || slices.ContainsFunc(k.Rooms, func(r desk.Room) bool { return r.Chat == chat })
}

// narrowed tells that a group is picked or something is looked for. Then also
// those who are hardly known are in the graph.
func (w *webbing) narrowed() bool {
	return w.room.Get() != "" || strings.TrimSpace(w.query.Get()) != ""
}

// undrawnOf counts those of the circle who are in the list, or not even sent,
// and never in the graph.
func (w *webbing) undrawnOf(circle desk.Circle) int {
	if strings.TrimSpace(w.query.Get()) != "" {
		return max(0, len(w.shown())-len(without(w.drawable(), circle)))
	}
	if w.room.Get() != "" {
		return 0
	}
	n := w.web()
	if circle != "" && n.HiddenIn != nil {
		return n.HiddenIn[circle] + w.hardly()
	}
	return n.Hidden + w.hardly()
}
