package view

import (
	"slices"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/words"
)

// The language can be changed from every place that shows on its own: whoever
// cannot read the one that is on looks for the globe and for the name of their
// own language, which stands there as that language writes it.

// Tongue is one choice of the language: a tag of words.Tags, or "" for the
// system's.
type Tongue struct {
	Tag, Name string
	On        bool
}

// Tongues are the choices, the system's first.
func (m *Model) Tongues() []Tongue {
	now := m.Language.Peek()
	all := []Tongue{{"", m.T.Appearances[0], now == ""}}
	for _, tag := range words.Tags {
		all = append(all, Tongue{tag, words.Names[tag], now == tag})
	}
	return all
}

// SetLanguage shows everything in another language, at once.
func (m *Model) SetLanguage(tag string) {
	m.Language.Set(tag)
	m.Choose(tag)
}

func (m *Model) tongueMenu(menu *ui.Menu) {
	for i, x := range m.Tongues() {
		menu.Item(x.Name).Radio(x.On).OnClick(func() { m.SetLanguage(x.Tag) })
		if i == 0 {
			menu.Separator()
		}
	}
}

// tongue is the globe with the name of the language that is on.
func (m *Model) tongue() ui.Element {
	b := button(words.Names[m.T.Locale], icons.Globe, bare, func() {}).Label(m.T.Tongue()).Tooltip(m.T.Tongue())
	return b.PopoverMenuButton(m.tongueMenu)
}

// tongues are all of them side by side, for a page that somebody sees first.
func (m *Model) tongues() {
	at := ui.NewSignal(slices.Index(words.Tags, m.T.Locale))
	names := make([]string, len(words.Tags))
	for i, tag := range words.Tags {
		names[i] = words.Names[tag]
	}
	ui.Row().Style(s.Gap(10), s.Align(s.Center), s.Justify(s.Center), s.NoShrink(true)).Children(func() {
		ui.Icon(icons.Globe).Style(s.Width(16), s.Height(16), s.TextColor(s.Palette.TextMuted), s.NoShrink(true))
		ui.Segmented(at, names...).Label(m.T.Tongue()).OnChange(func() { m.SetLanguage(words.Tags[at.Peek()]) })
	})
}
