package view

import (
	"context"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// Every jump out of what a page shows goes through jump, which keeps the place
// it was made from: Go, and whatever opens something on a page. back returns
// there as it was. Only the sidebar, the tabs of a phone and the menus of the
// app use Visit, which begins anew. way_test.go sees to it that no page is
// changed past these.

// trace is where the user was, with what they had chosen there.
type trace struct {
	page, tool, made string
	year             int
	folks            bool
	memo             memoed
	ask              string
	only             int
	list             int
	day              dayView
	dayOpen          map[string]bool
	agenda           calendar
	datesOpen        bool
	chatTab, scope   int
	spot             string
	unfolded         bool
	peopleTab        int
	guesses          bool
	find             string
	wanted           string
	all              bool
	// kept is what the page keeps by itself: what is looked for, whose card is
	// open and how far it is scrolled.
	kept map[string]any
}

// holder is one thing that a page keeps by itself while it shows.
type holder struct {
	get func() any
	set func(any)
}

// wayMost is how many steps are kept.
const wayMost = 50

// whereNow is the place that shows now.
func (m *Model) whereNow() trace {
	p := trace{
		page: m.page.Peek(), tool: m.toolOn.Peek(), made: m.madeOn.Peek(), year: m.yearOn.Peek(), folks: m.folksOn.Peek(),
		memo: m.memo.Peek(), ask: m.memoAsk.Peek(), only: m.only.Peek(), list: m.root().MemoryList.Peek(),
		day: m.day.Peek(), dayOpen: m.dayOpen.Peek(), agenda: m.agenda.Peek(), datesOpen: m.datesOpen.Peek(),
		chatTab: m.chatTab.Peek(), scope: m.talkScope.Peek(), spot: m.spot.Peek(), unfolded: m.unfolded.Peek(),
		peopleTab: m.peopleTab.Peek(), guesses: m.onlyGuesses.Peek(), find: m.madeFind.Peek(), wanted: m.wanted.Peek(), all: m.all.Peek(),
		kept: map[string]any{},
	}
	for key, h := range m.holding {
		p.kept[key] = h.get()
	}
	return p
}

// same tells whether two places are one and the same page, whatever is chosen on it.
func (p trace) same(o trace) bool {
	return p.page == o.page && p.tool == o.tool && p.made == o.made && p.year == o.year && p.folks == o.folks &&
		(p.page != pageDaily || p.day.Of == o.day.Of) &&
		(p.page != pageMemory || p.memo.Open == o.memo.Open && p.memo.Who == o.memo.Who && p.memo.Base == o.memo.Base &&
			(p.memo.Base == 0 || p.memo.Way[p.memo.Base-1] == o.memo.Way[o.memo.Base-1]))
}

// jump does what leads to another place, and keeps the one that it leads from.
func (m *Model) jump(do func()) {
	if m.jumping { // part of a jump already
		do()
		return
	}
	from := m.whereNow()
	m.jumping, m.returning = true, nil
	do()
	m.jumping = false
	if from.same(m.whereNow()) {
		return
	}
	way := m.trail.Peek()
	m.trail.Set(append(way[max(0, len(way)-wayMost+1):len(way):len(way)], from))
}

// Go leads to a page, and back from there. Of this Mac, when the island asks.
func (m *Model) Go(page string) { m.jump(func() { m.leadTo(page) }) }

// Visit begins anew at a page, as its row in the sidebar does.
func (m *Model) Visit(page string) {
	m.returning = nil
	m.trail.Set(nil)
	m.leadTo(page)
	if page == pageMemory {
		m.fromStart()
	}
}

// leadTo has a page as it opens.
func (m *Model) leadTo(page string) {
	m.showing.Set("")
	m.yearOn.Set(0)
	m.toolOn.Set("")
	m.madeOn.Set("")
	m.aim.Set("")
	m.folksOn.Set(false)
	m.onlyGuesses.Set(false)
	if m.day.Peek().Of.Key != "" {
		m.dayAbout(subject{}, "")
	}
	if page == pageSessions {
		page = pageChats
		m.spot.Set(spotPast)
	} else if page == pageChats && m.spot.Peek() == spotPast {
		m.spot.Set(spotAll)
	}
	m.page.Set(page)
	// An AI that was signed in to meanwhile is found.
	if x := m.snap.Peek().AI; page == pageHome && x != nil && !x.Usable() && !m.locked.Peek() {
		go func() { _, _ = m.svc.Do(context.Background(), desk.Action{Do: desk.LookAI}) }()
	}
}

// onMap is how many steps one went on the map of the memory since it opened.
func (m *Model) onMap() int {
	x := m.memo.Get()
	if m.page.Get() != pageMemory || x.Open != "" || m.asList() {
		return 0
	}
	return max(0, len(x.Way)-x.Base)
}

// returns tells whether there is a step back.
func (m *Model) returns() bool {
	return m.yearOn.Get() != 0 || m.onMap() > 0 || len(m.trail.Get()) > 0
}

// back is one step back: on the map, or to the place that led here.
func (m *Model) back() {
	if m.yearOn.Peek() != 0 {
		m.yearOn.Set(0)
		return
	}
	if ui.Untrack(m.onMap) > 0 {
		way := m.memo.Peek().Way
		m.along(way[:len(way)-1])
		return
	}
	way := m.trail.Peek()
	now := m.whereNow()
	for n := len(way); n > 0; n = len(way) {
		p := way[n-1]
		if way = way[:n-1]; !p.same(now) { // what was here may have been deleted
			m.trail.Set(way)
			m.restore(p)
			return
		}
	}
	m.trail.Set(nil)
}

// restore shows a place as it was left. What is gone by now is left out.
func (m *Model) restore(p trace) {
	if p.tool != "" && len(m.box().Items) > 0 && m.toolOf(p.tool).ID == "" {
		p.tool = ""
	}
	there := p.page == m.page.Peek()
	m.root().MemoryList.Set(p.list)
	m.returning = p.kept
	if p.page == pageMemory {
		p.memo.Returned, p.memo.Answering = true, false
		m.memoAsk.Set(p.ask)
		m.only.Set(p.only)
		m.memo.Set(p.memo)
	}
	if p.page == pageDaily {
		m.day.Set(p.day)
		m.dayOpen.Set(p.dayOpen)
	}
	if p.page == pageDates {
		m.agenda.Set(p.agenda)
		m.datesOpen.Set(p.datesOpen)
	}
	if p.page == pageChats {
		m.chatTab.Set(p.chatTab)
		m.talkScope.Set(p.scope)
		m.spot.Set(p.spot)
		m.unfolded.Set(p.unfolded)
		m.wanted.Set(p.wanted)
		m.all.Set(p.all)
	}
	if p.page == pagePeople {
		m.peopleTab.Set(p.peopleTab)
		m.onlyGuesses.Set(p.guesses)
	}
	m.aim.Set("")
	m.madeFind.Set(p.find)
	m.toolOn.Set(p.tool)
	m.madeOn.Set(p.made)
	m.folksOn.Set(p.folks)
	m.yearOn.Set(p.year)
	m.page.Set(p.page)
	if there {
		for key, v := range p.kept {
			if h, ok := m.holding[key]; ok {
				h.set(v)
			}
		}
		switch p.page {
		case pageMemory:
			m.readMemory()
		case pageDaily:
			m.again()
		}
	}
	// What the page did not ask for by then is not for what opens on it later.
	m.returned++
	n := m.returned
	time.AfterFunc(time.Second, func() {
		m.post(func() {
			if m.returned == n {
				m.returning = nil
			}
		})
	})
}

// stays has a choice of the page that shows come back with it.
func stays[T any](m *Model, key string, v *ui.Signal[T]) *ui.Signal[T] {
	if was, ok := m.returning[key].(T); ok {
		delete(m.returning, key)
		v.Set(was)
	}
	m.hold(key, func() any { return v.Peek() }, func(x any) {
		if x, ok := x.(T); ok {
			v.Set(x)
		}
	})
	return v
}

// scrolled keeps how far a part of the page is scrolled.
func (m *Model) scrolled(key string) *ui.ScrollState {
	at := ui.NewScrollState()
	if y, ok := m.returning["scroll "+key].(float32); ok {
		delete(m.returning, "scroll "+key)
		at.ScrollTo(0, y)
	}
	m.hold("scroll "+key, func() any {
		return ui.Untrack(func() float32 {
			if _, y, ok := at.Target(); ok {
				return y
			}
			return at.Y()
		})
	}, func(y any) {
		if y, ok := y.(float32); ok {
			at.ScrollTo(0, y)
		}
	})
	return at
}

func (m *Model) hold(key string, get func() any, set func(any)) {
	h := &holder{get, set}
	m.holding[key] = h
	ui.OnCleanup(func() {
		if m.holding[key] == h { // the next page may have its own by now
			delete(m.holding, key)
		}
	})
}

// titleOf is the name of a place on the button that leads back to it.
func (m *Model) titleOf(p trace) string {
	t := m.T
	switch p.page {
	case pageTools:
		if p.tool != "" {
			if x := m.toolOf(p.tool); x.Title != "" {
				return x.Title
			}
		}
		return t.Tools.Title
	case pageSettings:
		switch what, id, _ := strings.Cut(p.made, ":"); what {
		case "":
			return t.Settings
		case madeRules:
			return t.InForce.Title
		case madeShelf:
			if x := shelfOf(id); x.id != "" {
				return x.name(t)
			}
			return t.Settings
		case madeAll:
			return t.Made.Title
		}
		return t.Made.Built
	case phoneMemoryPage:
		return t.Memory.Title
	case pageMemory:
		if x := p.memo; x.Open != "" && x.One.Title != "" {
			return x.One.Title
		} else if x.Open == "" && x.Who != "" {
			return x.Name
		} else if x.Open == "" && p.list == 0 && len(x.Way) > 0 && x.Way[len(x.Way)-1].Name != "" {
			return x.Way[len(x.Way)-1].Name
		}
		return t.Memory.Title
	case pagePeople:
		if id, _ := p.kept["chosen"].(string); id != "" {
			if k := find(m.web().People, func(k desk.Known) bool { return k.ID == id }); k.Name != "" {
				return k.Name
			}
		}
		return t.People
	case pageDaily:
		if p.day.Of.Name != "" {
			return p.day.Of.Name
		}
		return t.Daily.Title
	case pageChats:
		if p.folks {
			return t.Folks.Title
		}
		if p.spot == spotWaits && !onPhone {
			return t.Waits.Tab
		}
		return t.Chats
	case pageHandover:
		return t.Handover.Title
	}
	for _, x := range m.places() {
		if x.ID == p.page {
			return x.Label
		}
	}
	return t.Home
}

// from is the name of what back leads to, empty for nothing.
func (m *Model) from() string {
	if m.onMap() > 0 {
		x := m.memo.Get()
		if n := len(x.Way); n > 1 && x.Way[n-2].Name != "" {
			return x.Way[n-2].Name
		}
		return m.T.Memory.Title
	}
	if way := m.trail.Get(); len(way) > 0 {
		return m.titleOf(way[len(way)-1])
	}
	return ""
}

// backButton is at the top left of every page that something led to, the same
// everywhere. up is where a page below another one leads without that, or nil.
func (m *Model) backButton(up func()) {
	ui.DynamicOn(m.from, func(name string) {
		label, do := m.T.Made.Back, up
		if name != "" {
			label, do = label+" "+name, m.back
		}
		if do == nil {
			return
		}
		ui.ButtonBase().Label(label).Tooltip(label).OnClick(do).
			Style(s.Direction(s.Horizontal), s.Align(s.Center), s.Gap(2), s.Height(28), s.Padding(0, 8, 0, 4), s.Margin(0, 2, 0, -8), s.Radius(7), s.NoShrink(true), s.MaxWidth(190),
				s.TextColor(s.Palette.TextMuted), s.Hover(s.Background(quiet)), s.FocusVisible(s.Background(quiet))).
			Children(func() {
				ui.Icon(icons.ChevronLeft).Style(s.Width(16), s.Height(16), s.NoShrink(true))
				if name != "" {
					ui.Text(name).Style(normal, oneLine, s.MinWidth(0))
				}
			})
	})
}

// backKeys are the ways to go back without the button: Command and the left
// bracket, the button on the side of a mouse, the gesture of a phone and, where
// nothing else takes it, Escape.
func (m *Model) backKeys() {
	ui.DynamicOn(m.returns, func(can bool) {
		if !can {
			return // the key is for others then: Android leaves the app
		}
		ui.Shortcut(ui.Cmd, ui.KeyBracketLeft, m.back)
		ui.Shortcut(0, ui.KeyBack, m.back)
		c := ui.Current()
		ui.Shortcut(0, ui.KeyEscape, func() {
			if !c.FocusTakesText() {
				m.back()
			}
		})
	})
}
