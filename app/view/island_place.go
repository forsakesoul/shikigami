package view

import (
	"slices"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// Side is where along the top edge the island is.
type Side string

const (
	Middle Side = ""
	Left   Side = "left"
	Right  Side = "right"
)

// IslandPlace is where the user wants the island. This Mac keeps it, for the
// displays are its own.
type IslandPlace struct {
	Side Side `json:"side,omitempty"`
	// Screen is the ID of the only display that has it, empty for all, and Name
	// is what that was called when it was chosen.
	Screen string `json:"screen,omitempty"`
	Name   string `json:"name,omitempty"`
}

// Screen is a display to choose.
type Screen struct{ ID, Name string }

// On is the index of the display that alone has the island, or -1 for all: also
// while the chosen one is not connected, for what waits has to show somewhere.
func (p IslandPlace) On(all []Screen) int {
	if p.Screen == "" {
		return -1
	}
	return slices.IndexFunc(all, func(x Screen) bool { return x.ID == p.Screen })
}

// sideGap is what stays free between the edge of the screen and the island.
const sideGap = 16

// inset is what the window has beside an open card, for its shadow.
const inset = (IslandWidth - cardWidth) / 2

// WindowLeft is where the window has to be on a display from left on, width
// wide, for an island at one of its sides.
func (p IslandPlace) WindowLeft(left, width float64) int {
	if p.Side == Right {
		return int(left+width) - sideGap + inset - IslandWidth
	}
	return int(left) + sideGap - inset
}

// placesIsland: there is an island whose place can be chosen.
func (m *Model) placesIsland() bool {
	n := m.notify()
	return m.PlaceIsland != nil && !m.NoIsland && m.host == nil && (n.Decide == desk.OnIsland || n.Fault == desk.OnIsland || n.Steady)
}

// severalScreens: with one display there is nothing to choose, but a choice made
// before can be taken back.
func (m *Model) severalScreens() bool {
	return len(m.Screens.Get()) > 1 || m.IslandAt.Get().Screen != ""
}

// knowsIsland: a shikigami that does not know Steady tells nothing of the day
// either.
func (m *Model) knowsIsland() bool { return !m.NoIsland && m.snap.Get().Pulse != nil }

func (m *Model) islandPage() {
	t := m.T.Notify
	plate(func() {
		ui.Show(m.knowsIsland, func() {
			m.item("steady", func() {
				setting(t.Steady, t.SteadySub, func() {
					m.toggle(t.Steady, func() bool { return m.notify().Steady }, func(on bool) {
						m.Do(desk.Action{Do: desk.NoticeSet, ID: "steady", Text: onOff(on)})
					})
				})
			})
			line()
		})
		m.placeSettings()
		seamless()
	})
}

// placeSettings are the lines about where the island is.
func (m *Model) placeSettings() {
	t := m.T.Notify
	ui.Show(m.placesIsland, func() {
		sides := []Side{Left, Middle, Right}
		m.item("place", func() {
			setting(t.Place, func() string {
				if m.IslandAt.Get().Side == Right {
					return t.PlaceRight
				}
				return t.PlaceSub
			}, func() {
				v := ui.NewSignal(slices.Index(sides, ui.Untrack(m.IslandAt.Get).Side))
				ui.Segmented(v, t.Sides[0], t.Sides[1], t.Sides[2]).Label(t.Place).OnChange(func() {
					now := m.IslandAt.Peek()
					now.Side = sides[max(v.Peek(), 0)]
					m.placeIsland(now)
				})
			})
		})
		line()
		ui.Show(m.severalScreens, func() {
			m.item("screen", func() {
				setting(t.Screen, func() string {
					if at := m.IslandAt.Get(); at.Screen != "" && at.On(m.Screens.Get()) < 0 {
						return t.ScreenGone
					}
					return t.ScreenSub
				}, func() {
					ui.DynamicOn(func() string {
						key := m.IslandAt.Get().Screen
						for _, x := range m.Screens.Get() {
							key += "\n" + x.ID + "\t" + x.Name
						}
						return key
					}, func(string) {
						ids, names := m.screenNames()
						at := ui.Untrack(m.IslandAt.Get)
						v := ui.NewSignal(at.Screen)
						ui.SelectNamed(v, ids, func(id string) string { return names[id] }).Label(t.Screen).Style(s.Width(190)).OnChange(func() {
							now := m.IslandAt.Peek()
							now.Screen, now.Name = v.Peek(), ""
							if now.Screen != "" {
								now.Name = names[now.Screen]
							}
							m.placeIsland(now)
						})
					})
				})
			})
			line()
		})
	})
}

// screenNames are the displays to choose from, all of them first. Two of the
// same name get a number.
func (m *Model) screenNames() (ids []string, names map[string]string) {
	all, at := ui.Untrack(m.Screens.Get), ui.Untrack(m.IslandAt.Get)
	ids, names = []string{""}, map[string]string{"": m.T.Notify.AllScreens}
	times := map[string]int{}
	for _, x := range all {
		name := x.Name
		if times[x.Name]++; times[x.Name] > 1 {
			name += " " + strconv.Itoa(times[x.Name])
		}
		ids, names[x.ID] = append(ids, x.ID), name
	}
	if at.Screen != "" && at.On(all) < 0 {
		ids, names[at.Screen] = append(ids, at.Screen), at.Name
	}
	return ids, names
}

func (m *Model) placeIsland(to IslandPlace) {
	was := m.IslandAt.Peek()
	m.IslandAt.Set(to)
	if err := m.PlaceIsland(to); err != nil {
		m.IslandAt.Set(was)
		m.fail(err)
	}
}
