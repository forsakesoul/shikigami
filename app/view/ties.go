package view

import (
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// tie is one step up: who reports to whom, by the IDs of the people. The user
// is "me".
type tie struct {
	from, to string
	sure     bool
}

// ties is who reports to whom, as far as it is known or guessed.
type ties map[string]tie

func tied(people []desk.Known, me []desk.Part) ties {
	owner, out := map[string]string{"me": "me"}, ties{}
	for _, k := range people {
		if k.Left != "" {
			continue // has no place in it any more
		}
		for _, x := range k.Sides {
			owner[x.Key] = k.ID
		}
	}
	add := func(id string, p desk.Part) {
		if to := owner[p.To]; to != "" && to != id {
			out[id] = tie{id, to, p.Sure}
		}
	}
	add("me", desk.Side{Parts: me}.Of("boss"))
	for _, k := range people {
		for _, x := range k.Sides {
			if x.App == "lark" && k.Left == "" {
				add(k.ID, x.Of("boss"))
			}
		}
	}
	return out
}

// above is the way up from somebody to whoever reports to nobody.
func (t ties) above(id string) (out []tie) {
	seen := map[string]bool{id: true}
	for {
		x, ok := t[id]
		if !ok || seen[x.to] {
			return out
		}
		out, id = append(out, x), x.to
		seen[id] = true
	}
}

// under are those who report to somebody directly.
func (t ties) under(id string) (out []tie) {
	for _, x := range t {
		if x.to == id {
			out = append(out, x)
		}
	}
	slices.SortFunc(out, func(a, b tie) int {
		if a.from < b.from {
			return -1
		}
		return 1
	})
	return out
}

// shared is the way from the user up to the first one who is also above
// somebody, or is them. None: there is nobody.
func (t ties) shared(id string) []tie {
	theirs := map[string]bool{id: true}
	for _, x := range t.above(id) {
		theirs[x.to] = true
	}
	up := t.above("me")
	if theirs["me"] {
		return nil // they report to the user
	}
	for i, x := range up {
		if theirs[x.to] {
			return up[:i+1]
		}
	}
	return nil
}

// fewMates: in a larger group of the company a line to everybody says nothing.
const fewMates = 12

// mates are those who talk with the user in the same group as somebody, by the
// group. The names of the groups are in the order of the list.
func mates(people []desk.Known, id string) (rooms []desk.Room, in map[string][]string) {
	in = map[string][]string{}
	rooms = find(people, func(k desk.Known) bool { return k.ID == id }).Rooms
	for _, r := range rooms {
		for _, k := range people {
			if k.ID != id && slices.ContainsFunc(k.Rooms, func(x desk.Room) bool { return x.Chat == r.Chat }) {
				in[r.Chat] = append(in[r.Chat], k.ID)
			}
		}
		if strings.HasPrefix(r.Chat, "oc_") && len(in[r.Chat]) > fewMates {
			delete(in, r.Chat)
		}
	}
	return rooms, in
}

// kin is everybody who belongs to somebody in the graph.
func (t ties) kin(id string) map[string]bool {
	out := map[string]bool{id: true}
	for _, l := range [][]tie{t.above(id), t.under(id), t.shared(id)} {
		for _, x := range l {
			out[x.from], out[x.to] = true, true
		}
	}
	return out
}
