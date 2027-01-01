package view

import (
	"cmp"
	"slices"
	"strings"
	"unicode/utf16"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
)

func (m *Model) canEditFolk() bool {
	return onPhone && !m.Demo && m.paired == nil && m.phase.Get() == ready && !m.locked.Get() && m.snap.Get().PhoneEdit && m.remote.Mac != nil && m.remote.Mac() != ""
}

// Keep the phone allowlist narrower than the desktop profile.
func phoneFolkFields(side desk.Side) []string {
	fields := []string{"call", "mention", "city", "tone", "pron"}
	if side.App == "lark" {
		fields = append(fields, "title", "team", "office", "near", "boss")
	} else {
		fields = append(fields, "relation", "met", "about")
	}
	return append(fields, "phone", "email", "birthday", "recall")
}

func (m *Model) folkAccount(k desk.Known, side desk.Side) string {
	name := k.Name
	if side.Name != name {
		name = dotted(name, side.Name)
	}
	return dotted(name, cmp.Or(m.T.Net.Apps[side.App], side.App))
}

func (m *Model) editFolk(k desk.Known) {
	t := m.T
	w := &webbing{Model: m}
	sides := slices.DeleteFunc(slices.Clone(k.Sides), func(x desk.Side) bool { return x.Key == "" })
	open, account, field := ui.NewSignal(false), ui.NewSignal(0), ui.NewSignal("")
	ui.DynamicOn(open.Get, func(up bool) {
		if !up {
			button(t.Folks.Edit, nil, plain, func() { open.Set(true) }).Style(s.Height(44))
			return
		}
		cancel := func() { field.Set(""); open.Set(false) }
		ui.Column().Style(card, s.Padding(12), s.Gap(8), s.NoShrink(true)).Children(func() {
			ui.Row().Style(s.Align(s.Center)).Children(func() {
				ui.Text(t.Folks.Edit).Style(strong, s.Grow(1), s.MinWidth(0))
				button(t.Cancel, nil, bare, cancel).Style(s.Height(44))
			})
			ui.DynamicOn(account.Get, func(i int) {
				side := sides[i]
				name := m.folkAccount(k, side)
				ui.Text(name).Style(strong)
				send := func(a desk.Action) {
					if ui.Untrack(m.canEditFolk) {
						m.phoneEdit(a)
					}
				}
				ui.DynamicOn(field.Get, func(tag string) {
					if tag == "" {
						if len(sides) > 1 {
							ui.Text(t.Net.Accounts).Style(small)
							for j, x := range sides {
								if j != i {
									button(m.folkAccount(k, x), nil, plain, func() { account.Set(j) }).Style(s.Height(44), s.MaxWidth(s.Fill))
								}
							}
						}
						button(t.Folks.Merge, nil, plain, func() { field.Set("merge") }).Style(s.Height(44))
						if len(sides) > 1 {
							button(t.Folks.Split, nil, plain, func() { field.Set("split") }).Style(s.Height(44))
						}
						for _, key := range phoneFolkFields(side) {
							label := w.partName(key)
							value := side.Of(key)
							text := cmp.Or(w.names(key)[value.Text], value.Text)
							if value.To == "me" {
								text = t.Net.Me
							} else if text == "-" {
								text = t.Net.NoNick
							}
							if key == "recall" {
								label = dotted(t.Recall.Title, t.Recall.Note)
							} else if what := t.Recall.Whats[key]; what != "" {
								label = dotted(t.Net.Add, what)
							}
							ui.ButtonBase().Label(label).OnClick(func() { field.Set(key) }).Style(s.Width(s.Fill), s.MinHeight(44), s.Align(s.Center), s.Gap(8)).Children(func() {
								ui.Text(label).Style(strong, s.Grow(1), s.MinWidth(0))
								ui.Text(cmp.Or(text, "›")).Style(small, oneLine, s.MaxWidth(s.Percent(55)))
							})
						}
						return
					}
					back := func() { field.Set("") }
					switch tag {
					case "merge":
						ui.Text(t.Folks.Merge).Style(strong)
						m.pickFolk(k, func(other string, key string) {
							send(desk.Action{Do: desk.NoteLink, ID: side.Key, Person: key, Name: dotted(name, other)})
						})
					case "split":
						ui.Text(t.Folks.SplitFrom(name)).Style(strong)
						for _, x := range sides {
							if x.Key == side.Key {
								continue
							}
							other := m.folkAccount(k, x)
							button(other, nil, plain, func() { send(desk.Action{Do: desk.NotePart, ID: side.Key, Person: x.Key, Name: dotted(other, name)}) }).Style(s.Height(44), s.MaxWidth(s.Fill))
						}
					default:
						m.folkField(k, side, tag, send)
					}
					button(t.Net.Close, nil, plain, back).Style(s.Height(44))
				})
			})
		})
	})
}

func (m *Model) folkField(k desk.Known, side desk.Side, tag string, send func(desk.Action)) {
	w, t := &webbing{Model: m}, m.T
	p := side.Of(tag)
	label, hint := w.partName(tag), ""
	if tag == "recall" {
		label, hint = dotted(t.Recall.Title, t.Recall.Note), t.Recall.Hint
	} else if what := t.Recall.Whats[tag]; what != "" {
		label, hint = dotted(t.Net.Add, what), t.Recall.Hints[tag]
	}
	ui.Text(label).Style(strong)
	set := func(text, person string) {
		send(desk.Action{Do: desk.NoteSet, ID: side.Key, Tag: tag, Text: text, Person: person, Name: dotted(m.folkAccount(k, side), label)})
	}
	if p.Text != "" {
		button(t.Net.Clear, nil, danger, func() { set("", "") }).Style(s.Height(44))
	}
	switch {
	case tag == "boss":
		button(t.Net.Me, nil, plain, func() { set(t.Net.Me, "me") }).Style(s.Height(44))
		m.pickFolk(k, func(name string, key string) { set(name, key) })
	case len(ordered(tag)) > 0:
		for _, v := range ordered(tag) {
			kind := plain
			if v == p.Text {
				kind = primary
			}
			button(w.names(tag)[v], nil, kind, func() { set(v, "") }).Style(s.Height(44))
		}
	default:
		if tag == "call" || tag == "mention" {
			button(t.Net.NoNick, nil, plain, func() { set("-", "") }).Style(s.Height(44))
			if p.Text == "-" {
				p.Text = ""
			}
		}
		draft := ui.NewSignal(p.Text)
		valid := func() bool {
			v := strings.TrimSpace(draft.Get())
			return v != "" && len(utf16.Encode([]rune(v))) <= 200
		}
		ui.TextInput(draft).Label(label).Placeholder(cmp.Or(hint, label)).Style(s.Width(s.Fill), s.Height(46), s.FontSize(16))
		button(t.Folks.Save, nil, primary, func() {
			if ui.Untrack(valid) {
				set(strings.TrimSpace(draft.Peek()), "")
			}
		}).Disabled(func() bool { return !valid() || m.locked.Get() }).Style(s.Height(44))
	}
}

// Search outside the current list filters and select a real account, never
// a display name or the aggregate person ID.
func (m *Model) pickFolk(k desk.Known, pick func(name, key string)) {
	query := ui.NewSignal("")
	got, busy, read := m.fetchFolks(query, ui.NewSignal(0), ui.NewSignal(0))
	ui.SearchField(query).Placeholder(m.T.Net.Search).Label(m.T.Net.Search).Style(s.Height(44))
	ui.DynamicOn(got.Get, func(x *folkList) {
		found := false
		for _, other := range x.list {
			if other.ID == k.ID {
				continue
			}
			for _, side := range other.Sides {
				if side.Key == "" || slices.ContainsFunc(k.Sides, func(a desk.Side) bool { return a.Key == side.Key }) {
					continue
				}
				found = true
				name := m.folkAccount(other, side)
				ui.ButtonBase().Label(name).OnClick(func() { pick(name, side.Key) }).Style(s.Width(s.Fill), s.MinHeight(44), s.Justify(s.Start)).Children(func() {
					ui.Text(dotted(name, calling(other))).Style(normal, s.Grow(1), s.MinWidth(0))
				})
			}
		}
		if !found && x.read && x.failed == "" && x.next >= x.total {
			ui.Text(m.T.Folks.NotFound).Style(small)
		}
	})
	m.folkPaging(got, busy, read)
}
