package view

import (
	"regexp"
	"slices"

	"github.com/leeguooooo/shikigami/app/desk"
)

// ideasShown is how many sentences there are to tap at a time.
const ideasShown = 3

// plainName is one that shikigami finds in a sentence without an AI.
var plainName = regexp.MustCompile(`^[\p{L}\p{M}\p{N}]+(?: [\p{L}\p{M}\p{N}]+)?$`)

// ideas are the sentences to tap: only what the assistant can do, and what makes
// sense as things are now. What the user has had it do is not suggested again,
// except to go on after a pause. Once it did not understand, the usual ones are
// back, as its answer points to them.
func (m *Model) ideas(s desk.Snapshot) (out []string) {
	t := m.T.Assist
	if s.Talk == nil {
		return nil
	}
	used, lost := slices.Clone(s.Talk.Used), false
	for _, e := range s.Talk.Entries {
		lost = false
		for _, p := range e.Parts {
			switch p.Kind {
			case "waiting", "covered":
				used = append(used, p.Kind)
			case "did", "already":
				used = append(used, p.Act)
			case "unclear":
				lost = true
			}
		}
	}
	add := func(what, said string) {
		if lost || !slices.Contains(used, what) {
			out = append(out, said)
		}
	}
	if s.Paused {
		out = append(out, t.Ask[3])
	}
	covered := slices.DeleteFunc(slices.Clone(s.Chats), func(c desk.Chat) bool { return c.State == desk.Held })
	everybody := func(a desk.App) bool {
		return a == desk.Lark && s.All || a == desk.WeChat && s.WeChatAll || slices.ContainsFunc(s.Accounts, func(x desk.Seat) bool { return x.App == a && x.All })
	}
	some := len(covered) > 0 || slices.ContainsFunc(desk.Apps, everybody)
	waiting := slices.DeleteFunc(slices.Clone(s.Waiting), func(w desk.Wait) bool { return w.Idle != "" })
	if len(waiting) > 0 || !some || lost {
		add("waiting", t.Ask[0])
	}
	if some || lost {
		add("covered", t.Ask[1])
	}
	if some && !s.Paused {
		add("pause", t.Ask[2])
	}
	// By a name that could mean two, the user would have to pick.
	name := func(id, x string) bool {
		return len([]rune(x)) <= 20 && plainName.MatchString(x) &&
			!slices.ContainsFunc(s.Chats, func(c desk.Chat) bool { return c.Name == x && c.ID != id }) &&
			!slices.ContainsFunc(s.Waiting, func(w desk.Wait) bool { return w.Name == x && w.ID != id })
	}
	for _, w := range waiting {
		if w.Scope == desk.Person && !w.Shut && !everybody(w.App) && name(w.ID, w.Name) && !slices.ContainsFunc(s.Chats, func(c desk.Chat) bool { return c.ID == w.ID && c.App == w.App }) {
			add("cover", t.AskCover(w.Name))
			break
		}
	}
	for _, c := range covered {
		if c.State == desk.Covered && c.Scope == desk.Person && name(c.ID, c.Name) {
			add("hold", t.AskHold(c.Name))
			break
		}
	}
	// Tapped a moment ago: not twice.
	out = slices.DeleteFunc(out, func(x string) bool {
		return slices.ContainsFunc(m.outbox.Get(), func(o outgoing) bool { return o.said == x }) ||
			slices.ContainsFunc(s.Talk.Entries, func(e desk.Spoken) bool {
				return e.Said == x && (e.State == "asked" || e.State == "working")
			})
	})
	return out[:min(len(out), ideasShown)]
}
