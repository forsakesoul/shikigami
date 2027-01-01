package view

import (
	"cmp"
	"context"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/mobile"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// folkList is as much of the list of people as a phone has asked for.
type folkList struct {
	list   []desk.Known
	total  int
	next   int  // number of server rows consumed, including overlaps
	read   bool // there was an answer
	failed string
}

// folkCircles are what the list can be narrowed to.
var folkCircles = []desk.Circle{"", desk.Work, desk.Life}

// The list and the merge picker page through the same phone-safe results.
func (m *Model) fetchFolks(query *ui.Signal[string], circle, page *ui.Signal[int]) (got *ui.Signal[*folkList], busy *ui.Signal[bool], read func(bool)) {
	got, busy = ui.NewSignal(&folkList{}), ui.NewSignal(false)
	stop := func() {}
	ui.OnCleanup(func() { stop() })
	read = func(more bool) {
		stop()
		ctx, cancel := context.WithCancel(context.Background())
		stop = cancel
		ask := desk.FolksAsk{Query: strings.TrimSpace(query.Peek()), Circle: folkCircles[circle.Peek()]}
		if more {
			ask.From = got.Peek().next
		} else {
			page.Set(0)
			got.Set(&folkList{})
		}
		busy.Set(true)
		go func() {
			if !more && !typed(ctx, ask.Query) {
				return
			}
			x, err := m.svc.Folks(ctx, ask)
			m.post(func() {
				if ctx.Err() != nil {
					return
				}
				busy.Set(false)
				if err != nil {
					was := *got.Peek()
					was.read, was.failed = true, m.words(err)
					if !more {
						was.list, was.total = nil, 0
					}
					got.Set(&was)
					return
				}
				list := x.People
				next := ask.From + len(x.People)
				if more { // somebody may have moved up meanwhile
					list = slices.Clone(got.Peek().list)
					for _, k := range x.People {
						if !slices.ContainsFunc(list, func(y desk.Known) bool { return y.ID == k.ID }) {
							list = append(list, k)
						}
					}
					if len(x.People) == 0 {
						next = x.Total
					}
				}
				got.Set(&folkList{list: list, total: x.Total, next: next, read: true})
			})
		}()
	}
	read(false)
	ui.Watch(func() string { return fmt.Sprintf("%d/%d/%s", m.phoneRevision.Get(), circle.Get(), query.Get()) }, func(string, string) { read(false) })
	return
}

func (m *Model) folkPaging(got *ui.Signal[*folkList], busy *ui.Signal[bool], read func(bool)) {
	t := m.T.Net
	ui.Show(func() bool { x := got.Get(); return x.failed != "" && !busy.Get() }, func() {
		ui.Column().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
			ui.Text(func() string { return got.Get().failed }).Style(small, s.TextAlign(s.Center))
			button(t.TryAgain, icons.RefreshCw, plain, func() { read(len(got.Peek().list) > 0) })
		})
	})
	ui.Show(busy.Get, func() {
		ui.Row().Style(s.Justify(s.Center), s.Padding(8)).Children(func() { ui.Spinner().Style(s.Width(16), s.Height(16)) })
	})
	ui.Show(func() bool { x := got.Get(); return !busy.Get() && x.failed == "" && x.next < x.total }, func() {
		ui.Row().Style(s.Justify(s.Center)).Children(func() {
			button(func() string { x := got.Get(); return m.T.Folks.More(x.total - x.next) }, nil, plain, func() { read(true) })
		})
	})
}

func (m *Model) folks() {
	t := m.T.Net
	query, circle := ui.NewSignal(""), ui.NewSignal(0)
	mode, ring, page := ui.NewSignal(0), ui.NewSignal(-1), ui.NewSignal(0)
	who, open := ui.NewSignal(""), ui.NewSignal(false)
	got, busy, read := m.fetchFolks(query, circle, page)
	ui.Column().Style(s.Gap(12), s.NoShrink(true)).Children(func() {
		ui.SearchField(query).Placeholder(t.Search).Label(t.Search).Style(s.Height(34))
		ui.Segmented(circle, t.All, t.Work, t.Life).Label(m.T.People).Style(s.Height(38))
		ui.Segmented(mode, t.AsList, t.AsMap).Label(m.T.Folks.Title).Style(s.Height(38))
		m.phoneRingFilter(ring, page)
	})
	show := func(k desk.Known) { who.Set(k.ID); open.Set(true) }
	type selection struct {
		data               *folkList
		ring, mode, circle int
	}
	ui.DynamicOn(func() selection { return selection{got.Get(), ring.Get(), mode.Get(), circle.Get()} }, func(x selection) {
		if len(x.data.list) == 0 {
			return
		}
		list := phonePeople(x.data.list, x.ring)
		if x.mode == 1 {
			list = phoneMapPeople(list, folkCircles[x.circle])
		}
		ui.Column().Style(s.Gap(8), s.NoShrink(true)).Children(func() {
			ui.Text(m.T.Folks.Scope(len(list), len(x.data.list), x.data.total)).Style(small)
			switch {
			case len(list) == 0:
				ui.Text(m.T.Folks.NoMatch).Style(small, s.TextAlign(s.Center))
			case x.mode == 1:
				m.phonePeopleMap(list, folkCircles[x.circle], page, show)
			default:
				ui.Column().Style(card).Children(func() {
					for i, k := range list {
						if i > 0 {
							line()
						}
						m.folkRow(k, func() { show(k) })
					}
				})
			}
		})
	})
	m.folkPaging(got, busy, read)
	ui.Show(func() bool {
		x := got.Get()
		return x.read && !busy.Get() && x.failed == "" && len(x.list) == 0
	}, func() {
		ui.DynamicOn(func() bool { return strings.TrimSpace(query.Get()) != "" || circle.Get() != 0 }, func(sought bool) {
			if sought {
				nothing(icons.Users, m.T.Folks.NotFound, "", nil)
				return
			}
			nothing(icons.Users, m.T.Folks.None, m.T.Folks.NoneSub, nil)
		})
	})
	mobile.Sheet(open, mobile.SheetOptions{Detents: []float32{0.65, 1}}, func() {
		ui.DynamicOn(who.Get, func(id string) { m.folkSheet(id) })
	})
}

// calling is what somebody is to the user, in a few words.
func calling(k desk.Known) string {
	for _, what := range []string{"title", "relation"} {
		for _, x := range k.Sides {
			if p := x.Of(what); p.Text != "" {
				return p.Text
			}
		}
	}
	return ""
}

func (m *Model) folkRow(k desk.Known, press func()) {
	w := &webbing{Model: m}
	ui.ButtonBase().Label(k.Name).OnClick(press).Style(s.Direction(s.Horizontal), s.Width(s.Fill), s.Justify(s.Start), s.Align(s.Center), s.Gap(12), s.Padding(10, 16), s.NoShrink(true)).Children(func() {
		m.portrait(k.ID, k.Name, false, 38)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Row().Style(s.Gap(6), s.Align(s.Center)).Children(func() {
				ui.Text(k.Name).Style(strong, oneLine)
				ui.Text(nicks(k)).Style(small, oneLine)
			})
			ui.Text(func() string {
				if k.Left != "" {
					return dotted(calling(k), w.T.Net.Left)
				}
				var sources []string
				for _, side := range k.Sides {
					if name := w.T.Net.Apps[side.App]; name != "" && !slices.Contains(sources, name) {
						sources = append(sources, name)
					}
				}
				frequency := ""
				if k.Talk != nil {
					frequency = w.T.Net.Rings[k.Talk.Ring]
				}
				return dotted(cmp.Or(calling(k), frequency), strings.Join(sources, " / "))
			}).Style(small, oneLine)
		})
		if k.Talk != nil && k.Talk.Last != "" {
			ui.Text(func() string { return w.since(k.Talk.Last) }).Style(small, s.NoWrap(true), s.NoShrink(true))
		}
		ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.TextColor(gray), s.NoShrink(true))
	})
}

// folkSheet is the card of one, asked for when it opens.
func (m *Model) folkSheet(id string) {
	if id == "" {
		return
	}
	// Dispose the previous request and drafts even if the returned card is identical.
	ui.DynamicOn(m.phoneRevision.Get, func(int) { m.readFolkCard(id) })
}

func (m *Model) readFolkCard(id string) {
	type page struct {
		card   desk.Card
		failed string
	}
	got := ui.NewSignalFunc(page{}, func(a, b page) bool { return reflect.DeepEqual(a, b) })
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	read := func() {
		got.Set(page{})
		go func() {
			x, err := m.svc.Card(ctx, id)
			m.post(func() {
				if ctx.Err() != nil {
					return
				}
				if err != nil {
					got.Set(page{failed: m.words(err)})
					return
				}
				got.Set(page{card: x})
			})
		}()
	}
	read()
	ui.ScrollView().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		ui.Column().Style(s.Padding(4, 20, 32, 20), s.Gap(4)).Children(func() {
			ui.DynamicOn(func() string { return fmt.Sprintf("%+v", got.Get()) }, func(string) {
				x := ui.Untrack(got.Get)
				switch {
				case x.failed != "":
					ui.Text(x.failed).Style(small, s.TextAlign(s.Center), s.Padding(24, 0, 8, 0))
					ui.Row().Style(s.Justify(s.Center)).Children(func() { button(m.T.Net.TryAgain, icons.RefreshCw, plain, read) })
				case x.card.Person.ID == "":
					ui.Row().Style(s.Justify(s.Center), s.Padding(32)).Children(func() { ui.Spinner().Style(s.Width(20), s.Height(20)) })
				default:
					m.folkCard(x.card)
				}
			})
		})
	})
}

func (m *Model) folkCard(x desk.Card) {
	w, k, t := &webbing{Model: m}, x.Person, m.T
	ui.Row().Style(s.Gap(14), s.Align(s.Center), s.NoShrink(true)).Children(func() {
		m.portrait(k.ID, k.Name, false, 52)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(k.Name).Style(heading)
			ui.Text(nicks(k)).Style(small)
			if k.Left != "" {
				ui.Text(func() string { return t.Net.LeftSeen(w.since(k.Left)) }).Style(small)
			}
		})
	})
	ui.Text(func() string {
		terms := w.terms(k)
		if k.Talk != nil && k.Groups > 0 && (k.Talk.Last != "" || k.Talk.Group != "" || k.Talk.Days > 0) {
			terms = dotted(terms, t.Net.Together(k.Groups))
		}
		return dotted(t.Net.Rings[ringOf(k)], terms)
	}).Style(small, s.Padding(8, 0, 0, 0))
	tab := ui.NewSignal(0)
	hasMemory := func() bool { x := m.snap.Get(); return x.PhoneMemory || x.PhoneLibrary }
	ui.Show(hasMemory, func() {
		ui.Segmented(tab, t.Recall.About, t.Memory.Title).Label(k.Name).Style(s.Height(40), s.NoShrink(true))
	})
	related := func() bool { return hasMemory() && tab.Get() == 1 }
	ui.Show(related, func() { m.phoneMatters(k.ID) })
	ui.Show(func() bool { return !related() }, func() { m.folkDetails(x) })
}

func (m *Model) folkDetails(x desk.Card) {
	w, k, t := &webbing{Model: m}, x.Person, m.T
	if slices.ContainsFunc(k.Sides, func(side desk.Side) bool { return side.Key != "" }) {
		ui.Show(m.canEditFolk, func() { m.editFolk(k) })
	}
	fact := func(label string, text func() string) {
		ui.Row().Style(s.Gap(12), s.Padding(4, 0), s.Align(s.Start), s.NoShrink(true)).Children(func() {
			ui.Text(label).Style(normal, s.TextColor(s.Palette.TextMuted), s.Width(92), s.NoShrink(true))
			ui.Text(text).Style(normal, s.Grow(1), s.MinWidth(0)).Selectable()
		})
	}
	say := func(text string) func() string { return func() string { return text } }
	if _, ok := there(k, time.Now()); ok {
		fact(t.Recall.There, func() string {
			at, _ := there(k, m.now.Get())
			text := at.Format("15:04")
			if at.Format(time.DateOnly) != m.now.Get().Local().Format(time.DateOnly) {
				text = t.Dates.Day(at) + " " + text
			}
			if k.ZoneGuess {
				text = dotted(text, t.Recall.Likely)
			}
			return text
		})
	}
	if k.Gist.Text != "" {
		fact(t.Recall.Title, say(k.Gist.Text))
	}
	for _, n := range k.Contacts {
		if !n.Old && (n.What == "phone" || n.What == "email") {
			fact(t.Recall.Whats[n.What], say(n.Text))
		}
	}
	for _, n := range k.Own {
		if !n.Old && n.What == "birthday" {
			fact(t.Recall.Whats[n.What], say(m.sayOf(n)))
		}
	}
	for _, i := range k.Moments {
		if i.Text == "" || i.Text == k.Gist.Text {
			continue
		}
		label := t.Recall.Title
		if !i.Sure {
			label = dotted(label, t.Recall.Likely)
		}
		fact(label, say(i.Text))
	}
	for _, side := range k.Sides {
		var habits []desk.Number
		for _, o := range k.Own {
			if o.App == side.App && o.What == "habit" {
				habits = append(habits, o)
			}
		}
		if len(side.Parts)+len(side.Duties)+len(habits) == 0 && side.Name == "" && side.Circle == "" && t.Net.Apps[side.App] == "" {
			continue
		}
		ui.Row().Style(s.Gap(8), s.Align(s.Center), s.Margin(16, 0, 2, 0), s.NoShrink(true)).Children(func() {
			ui.Text(w.circleName(side.Circle)).Style(strong)
			ui.Text(t.Net.Apps[side.App]).Style(small)
		})
		if side.Name != "" && side.Name != k.Name {
			ui.Text(side.Name).Style(normal)
		}
		for _, p := range side.Parts {
			text := cmp.Or(w.names(p.What)[p.Text], p.Text)
			switch {
			case p.To == "me":
				text = t.Net.Me
			case p.Text == "-":
				text = t.Net.NoNick
			}
			if !p.Sure && p.By != "once" {
				text = t.Guessed(text)
			}
			fact(w.partName(p.What), say(text))
		}
		for i, d := range side.Duties {
			label, text := "", d.Text
			if i == 0 {
				label = t.Net.Duties
			}
			if !d.Sure {
				text = t.Guessed(text)
			}
			fact(label, say(text))
		}
		for _, o := range habits {
			text := o.Text
			if !o.At.IsZero() {
				text = dotted(text, o.At.Local().Format(time.DateOnly))
			}
			fact(t.Recall.Whats["habit"], say(text))
		}
	}
	if x.More {
		ui.Text(t.Folks.OnMac).Style(small, s.Padding(18, 0, 0, 0))
	}
}
