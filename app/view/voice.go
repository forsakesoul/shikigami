package view

import (
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// kept stands in the choice for a chosen Skill that is not among those found.
const kept = "kept"

// voiceSetting is which Skill of the user's gives replies their voice.
func (m *Model) voiceSetting() {
	t := m.T.Voice
	at := func() *desk.Voice { return m.snap.Get().Voice }
	ui.Show(func() bool { return at() != nil }, func() {
		m.item("voice", func() {
			setting(t.Setting, func() string {
				v := at()
				switch {
				case v == nil || !v.On:
					return t.Sub
				case v.State != "ok":
					return t.Broken(t.Why[v.State]) + " " + tilde(v.Path)
				case v.Cut:
					return tilde(v.Path) + " · " + t.Cut + " " + t.Alone
				}
				return tilde(v.Path) + " · " + t.Alone
			}, func() {
				// Made anew with what is there.
				ui.DynamicOn(func() string {
					v := at()
					if v == nil {
						return ""
					}
					key := []string{v.Path, v.State, v.Name}
					for _, x := range v.Found {
						key = append(key, x.ID, x.Name)
					}
					return strings.Join(key, "\n")
				}, func(string) {
					v := ui.Untrack(at)
					if v == nil {
						return
					}
					ids := []string{""}
					for _, x := range v.Found {
						ids = append(ids, x.ID)
					}
					now := func() string {
						x := at()
						if x == nil || !x.On {
							return ""
						}
						if i := slices.IndexFunc(x.Found, func(y desk.FoundVoice) bool { return y.Path == x.Path }); i >= 0 {
							return x.Found[i].ID
						}
						return kept
					}
					if ui.Untrack(now) == kept {
						ids = append(ids, kept)
					}
					ui.Row().Style(s.NoShrink(true)).Children(func() {
						m.pick(t.Setting, ids, 220, now, func(id string) string {
							switch id {
							case "":
								return t.Default
							case kept:
								return v.Name
							}
							i := slices.IndexFunc(v.Found, func(y desk.FoundVoice) bool { return y.ID == id })
							x := v.Found[i]
							if slices.ContainsFunc(v.Found, func(y desk.FoundVoice) bool { return y.ID != id && y.Name == x.Name }) {
								return x.Name + " · " + tilde(x.Path)
							}
							return x.Name
						}, func(id string) {
							switch id {
							case "":
								m.Do(desk.Action{Do: desk.DropVoice})
							case kept:
							default:
								m.Do(desk.Action{Do: desk.UseVoice, ID: id})
							}
						})
					})
				})
			})
		})
		line()
	})
}
