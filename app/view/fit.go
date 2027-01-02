package view

import (
	"maps"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// The app shows what goes with what is connected, and nothing about the rest:
// that is listed in one place, the connections in the settings. Whether a part
// shows is decided here and nowhere else, by the state of the model it is in, so
// that another Mac shows what is connected there.

// bond is something that can be connected. A chat app is one by its name.
type bond string

const (
	anyChat    bond = "chat"
	anything   bond = "any"
	byMail     bond = "mail"
	byCalendar bond = "calendar" // the one of this Mac
	byNotes    bond = "notes"
	byLark          = bond(desk.Lark)
	byDouyin   bond = "douyin"
	byWeCom         = bond(desk.WeCom)
	byFront         = bond(desk.FrontBot)
)

// beside are those that count for anything, beside the chat apps. The notes do
// not: nothing comes in through them.
var beside = []bond{byMail, byCalendar, byDouyin, byWeCom, byFront}

// Parts that are not a page.
const (
	partPhoneLibrary = "home:phone library"
	partNews         = "home:wechat news"
	partFolder       = "home:folder"
	partNotices      = "home:no notices"
	partCount        = "home:count"
	partAwake        = "home:awake"
	partSleep        = "settings:awake"
	partRex          = "home:rex"
	partMeet         = "home:meet"
	partWaits        = "home:who waits"
	partLeave        = "home:leave"
	partDays         = "home:days"
	partSwitches     = "home:switches"
	partCalm         = "home:nothing waits"
	partAll          = "settings:all of lark"
	partTrust        = "settings:trusted"
	partMarks        = "settings:marks"
	partDelegates    = "settings:delegates"
	partVoice        = "settings:voice"
	partLearn        = "settings:learning"
	partHooks        = "tools:hooks"
	partNotes        = "memory:notes"
	partWork         = "people:company"
)

// goesBy says what each page and part goes by: one of these has to be connected.
// Without any it always shows. A new page or part has to be here, or a test
// fails.
var goesBy = map[string][]bond{
	pageHome: nil, pageChats: nil, pageSessions: nil, pageSettings: nil, pageHandover: nil,
	pageDaily:  nil, // the sessions and what they changed are in it
	pageMemory: nil, // so are the matters of the sessions
	pageTools:  nil,
	pageAssist: {anything},
	pagePeople: {anyChat, byDouyin},
	pageTodos:  {byMail}, // they are found in the mails
	pageDates:  {anyChat, byMail, byCalendar},
	pageMail:   {byMail}, pageDouyin: {byDouyin}, pageWeCom: {byWeCom}, pageFront: {byFront},

	partPhoneLibrary: nil, // Daily report summaries need no chat connection.
	partNews:         {anyChat}, partFolder: {anything}, partNotices: {anything}, partCount: {anything}, partAwake: {anyChat}, partSleep: {anyChat}, partRex: {anything},
	partMeet: {anyChat}, partWaits: {anyChat}, partLeave: {anyChat}, partDays: {anyChat, byMail}, partSwitches: {anyChat, byDouyin}, partCalm: {anything},
	partAll: {byLark}, partTrust: {anyChat}, partMarks: {anyChat}, partDelegates: {anyChat}, partVoice: {anyChat, byMail}, partLearn: {anyChat},
	partHooks: {byLark}, partNotes: {byNotes}, partWork: {byLark, bond(desk.DingTalk), bond(desk.Slack), byWeCom},
}

// linkOf tells whether something is connected, and with sure false that nobody
// can say now. One whose sign-in ran out, or that cannot be read, is connected:
// its page says what is wrong.
func (m *Model) linkOf(b bond) (on, sure bool) {
	if b == byCalendar { // the app's own
		return m.MacEvents != nil && m.MacShown.Get(), true
	}
	x := m.snap.Get()
	if m.phase.Get() != ready {
		return false, false
	}
	switch b {
	case byMail:
		if x.Mail == nil {
			return false, true
		}
		r := x.Mail.Round
		if len(x.Mail.Items) > 0 || r != nil && len(r.Boxes) > 0 {
			return true, true
		}
		return false, r != nil && r.Joins // else mail-use has not answered yet
	case byNotes:
		n := x.Notes
		if n == nil {
			return false, true
		}
		return n.Doing != "" || n.Trouble != nil || n.State != "none" && n.State != "looking", n.State != "looking"
	case byDouyin:
		return x.Douyin != nil && (len(x.Douyin.Accounts) > 0 || x.Douyin.Adding != nil), true
	case byWeCom:
		return x.WeCom != nil && x.WeCom.On, true
	case byFront:
		return x.Front != nil && x.Front.Connected, true
	}
	c := find(x.Apps, func(c desk.Connection) bool { return bond(c.App) == b })
	return c.Connected, x.Apps != nil && c.State != "skipped"
}

// linked tells whether something is connected. While nobody can say, it is what
// it was the last time, so that no page comes and goes, and shows where that is
// not known either.
func (m *Model) linked(b bond) bool {
	switch b {
	case anything:
		return m.linked(anyChat) || slices.ContainsFunc(beside, m.linked)
	case anyChat:
		if x := m.snap.Get(); x.Apps != nil && m.phase.Get() == ready {
			return m.recorded(b, slices.ContainsFunc(x.Apps, func(c desk.Connection) bool { return m.linked(bond(c.App)) }))
		}
	default:
		if on, sure := m.linkOf(b); on || sure {
			return m.recorded(b, on)
		}
	}
	was, known := m.Bonds[string(b)]
	return was || !known
}

// recorded remembers what is sure.
func (m *Model) recorded(b bond, on bool) bool {
	if was, known := m.Bonds[string(b)]; !known || was != on {
		if m.Bonds = maps.Clone(m.Bonds); m.Bonds == nil {
			m.Bonds = map[string]bool{}
		}
		m.Bonds[string(b)] = on
		m.KeepBonds(m.Bonds)
	}
	return on
}

// fits tells whether a page or part belongs to what is connected.
func (m *Model) fits(part string) bool {
	if part == pageTodos && slices.ContainsFunc(m.todos().Items, func(t desk.Todo) bool { return t.Recording != "" }) {
		return true
	}
	return len(goesBy[part]) == 0 || slices.ContainsFunc(goesBy[part], m.linked)
}

// where shows a part only while it fits.
func (m *Model) where(part string, fn func()) {
	if len(goesBy[part]) == 0 {
		fn()
		return
	}
	ui.Show(func() bool { return m.fits(part) }, fn)
}

// aside tells that something is connected and the user does not want its page.
func (m *Model) aside(b bond) bool { return slices.Contains(m.snap.Get().Aside, string(b)) }

// placed tells whether a page has a place in the sidebar. The one that the user
// looks at does not go away under them.
func (m *Model) placed(page string) bool {
	if m.page.Get() == page {
		return true
	}
	return m.fits(page) && !m.aside(bond(page)) // such a page has the name of its connection
}

// connectFirst stands on the overview while nothing is connected.
func (m *Model) connectFirst() {
	t := m.T.Fit
	ui.Show(func() bool { return !m.linked(anything) }, func() {
		ui.Row().Style(card, s.Padding(16, 18), s.Gap(14), s.Align(s.Center), s.Wrap(true)).Children(func() {
			glyph(icons.Plus, toneAccent, 40)
			ui.Column().Style(s.Grow(1), s.Basis(300), s.MinWidth(0), s.Gap(2)).Children(func() {
				ui.Text(t.First).Style(heading)
				ui.Text(t.FirstSub).Style(small)
			})
			if !m.narrow() { // it is connected on the Mac
				button(t.Go, nil, primary, func() { m.toSetting(setLinks) })
			}
		})
	})
}

// connections is the one place with all that can be connected, each with what
// it adds. What is connected and not wanted is put away here too.
func (m *Model) connections() {
	plate(func() {
		ui.Text(m.T.Fit.Lead).Style(small, s.Padding(12, 16))
		ui.Show(func() bool { return m.snap.Get().Apps != nil }, func() {
			line()
			m.appRows(newRisk(), true)
		})
		m.itemIf("douyin", m.siteRow)
		m.itemIf("mail", m.mailRow)
		m.itemIf("calendar", m.calendarRow)
		m.itemIf("notes", m.notesRow)
		// With chrome-use there, it is among those received from login on.
		posts := func() bool { x := m.receive().X; return x != nil && x.Browser == "" }
		ui.Show(posts, func() { m.item("posts", m.postsRow) })
	})
}

// joint is a row of the connections that is no chat app.
func (m *Model) joint(b bond, title string, about func() string, trouble func() bool, control func(on bool)) {
	line()
	on := func() bool { is, _ := m.linkOf(b); return is }
	ui.Row().Style(row, s.Gap(12)).Children(func() {
		ui.DynamicOn(func() string {
			switch {
			case !on():
				return ""
			case trouble():
				return "trouble"
			}
			return "on"
		}, func(k string) {
			switch k {
			case "trouble":
				glyph(icons.CircleAlert, toneWait, 32)
			case "on":
				glyph(icons.Check, toneGood, 32)
			default:
				glyph(icons.Plus, toneQuiet, 32)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(title).Style(strong)
			ui.Text(about).Style(small)
		})
		if _, ok := goesBy[string(b)]; ok { // it has a page
			m.asideButton(b, title)
		}
		ui.DynamicOn(on, control)
	})
}

// asideButton puts the page of what is connected away, and back.
func (m *Model) asideButton(b bond, name string) {
	t := m.T.Fit
	ui.Show(func() bool { return m.snap.Get().Aside != nil && m.linked(b) }, func() {
		ui.DynamicOn(func() bool { return m.aside(b) }, func(away bool) {
			label := map[bool]string{true: t.Back, false: t.Away}[away]
			button(label, nil, bare, func() {
				m.Do(desk.Action{Do: desk.PutAside, ID: string(b), Text: onOff(!away)})
			}).Label(label + " " + name).Disabled(m.locked)
		})
	})
}

// keptOut is "off" for a chat app whose people are left out, "on" for one that
// is connected, and "" where there is nothing to choose.
func (m *Model) keptOut(app desk.App) string {
	r := find(m.web().Readings, func(r desk.Reading) bool { return r.App == app })
	switch {
	case r.App == "" || m.narrow() || !m.linked(bond(app)):
		return ""
	case r.Why == "hidden":
		return "off"
	}
	return "on"
}

// keepOut leaves the people of a chat app out, and lets them in again. On-call
// goes on there, so nothing about that is put away.
func (m *Model) keepOut(app desk.App) {
	t := m.T.Hide
	name := m.T.Net.Apps[string(app)]
	ui.DynamicOn(func() string { return m.keptOut(app) }, func(k string) {
		if k == "" {
			return
		}
		label, spoken := t.KeepOut, t.App(name)
		if k == "off" {
			label, spoken = t.Show, t.Show+" "+name
		}
		button(label, nil, bare, func() { m.note(desk.Action{Do: desk.NoteHide, Tag: string(app), Text: k}) }).Label(spoken).Disabled(m.locked)
	})
}

func (m *Model) mailRow() {
	t := m.T
	ui.Show(func() bool { return m.snap.Get().Mail != nil && !m.narrow() }, func() {
		m.joint(byMail, t.Mail, func() string {
			switch x := m.mailbox(); {
			case x.Trouble == "stopped":
				return t.MailStopped
			case x.Trouble != "":
				return t.MailUnread
			case len(m.round().Boxes) > 0:
				return strings.Join(m.round().Boxes, ", ")
			}
			if on, sure := m.linkOf(byMail); !on && !sure {
				return t.Apps.Unclear
			}
			return t.Fit.Mail
		}, func() bool { return m.mailbox().Trouble != "" }, func(on bool) {
			if on {
				button(t.WeCom.See, nil, plain, func() { m.Go(pageMail) }).Label(t.WeCom.See + " " + t.Mail)
				return
			}
			ui.Show(m.unjoined, func() {
				button(t.Apps.Connect, nil, primary, m.joinMail).Label(t.Apps.Connect + " " + t.Mail).Disabled(m.locked)
			})
		})
	})
}

func (m *Model) calendarRow() {
	if m.MacEvents == nil {
		return
	}
	t := m.T.Dates
	m.joint(byCalendar, t.MacTitle, func() string {
		if why := m.MacAccess.Get(); m.MacShown.Get() && (why == "unasked" || why == "denied") {
			return t.MacLacks[why]
		}
		return m.T.Fit.Calendar
	}, func() bool { x := m.MacAccess.Get(); return x == "unasked" || x == "denied" }, func(bool) {
		m.toggle(t.MacTitle, m.MacShown.Get, m.showMac)
	})
}

func (m *Model) notesRow() {
	t := m.T.Notes
	m.lookAtNotes()
	at := func() desk.Notes {
		if x := m.snap.Get().Notes; x != nil {
			return *x
		}
		return desk.Notes{}
	}
	ui.Show(func() bool { return m.snap.Get().Notes != nil && !m.narrow() }, func() {
		m.joint(byNotes, t.Title, func() string {
			switch x := at(); {
			case x.Trouble != nil && t.Troubles[x.Trouble.What] != "":
				return t.Troubles[x.Trouble.What]
			case t.Doing[x.Doing] != "":
				return t.Doing[x.Doing]
			case x.State == "old":
				return t.Old
			case x.State == "failed": // it is there, and says nothing now
				return t.Broken
			case x.State == "local" || x.State == "synced":
				return t.Count(x.Count)
			}
			return m.T.Fit.Notes
		}, func() bool { x := at(); return x.Trouble != nil || x.State == "old" || x.State == "failed" }, func(on bool) {
			if on {
				button(m.T.WeCom.See, nil, plain, func() { m.jump(func() { m.root().MemoryList.Set(1); m.leadTo(pageMemory); m.fromStart() }) }).Label(m.T.WeCom.See + " " + t.Title)
				return
			}
			button(t.Start, nil, primary, m.press(desk.NotesStart, "", "")).Label(t.Start + " " + t.Title).
				Disabled(func() bool { return m.locked.Get() || at().State != "none" })
		})
	})
}

// postsRow says how X is begun; once it is, it has a section of its own.
func (m *Model) postsRow() {
	t := m.T.Receive
	ui.Show(func() bool { x := m.receive().X; return x != nil && x.Browser == "" }, func() {
		line()
		ui.Row().Style(row, s.Gap(12)).Children(func() {
			glyph(icons.Plus, toneQuiet, 32)
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
				ui.Text(t.XTitle).Style(strong)
				ui.Text(t.XNew).Style(small)
			})
		})
	})
}

// seamless takes the line away below the last row, where what comes after it
// may not show.
func seamless() {
	ui.Box().Style(s.Height(1), s.Margin(-1, 0, 0, 0), s.Background(paper), s.NoShrink(true))
}
