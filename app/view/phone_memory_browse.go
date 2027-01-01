package view

import (
	"cmp"
	"context"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/mobile"
	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

type phoneShelf struct {
	*Model
	service desk.PhoneLibrary
	push    func(*memoryVisit)
}

// Keep the previous answer while following its sources. Never ask again on Back.
type memoryVisit struct {
	by, key, kind, query string
	prev                 *memoryVisit
	page                 *desk.LibraryPage
}

func (p *phoneShelf) browse(who string) {
	t := p.T.Memory
	open, current := ui.NewSignal(false), ui.NewSignal((*memoryVisit)(nil))
	p.push = func(v *memoryVisit) {
		if open.Peek() {
			v.prev = current.Peek()
		}
		current.Set(v)
		open.Set(true)
	}
	initial := 0
	if who == "" && p.root().MemoryList.Peek() != 1 {
		initial = 1
	}
	tab := ui.NewSignal(initial)
	if who == "" {
		ui.Watch(tab.Get, func(next, _ int) {
			if next == 2 {
				return
			}
			p.root().MemoryList.Set(1 - next)
			p.root().KeepMemoryList(next == 0)
		})
	}
	labels := []string{p.T.Net.AsList, p.T.Net.AsMap}
	if who == "" {
		labels = append(labels, t.PhoneFind)
	}
	ui.Segmented(tab, labels...).FillEqually().Label(t.Title).Style(s.Height(40), s.NoShrink(true))
	ui.DynamicOn(tab.Get, func(i int) {
		switch i {
		case 0:
			p.phoneList(who, func(ctx context.Context, key, q string, from int) (desk.Things, error) {
				x, err := p.service.Library(ctx, "list", key, "", q, from)
				return x.Things, err
			}, p.detail)
		case 1:
			v := &memoryVisit{by: "map", key: who}
			if who != "" {
				v.kind = "person"
			}
			p.read(v)
		case 2:
			q := ui.NewSignal("")
			ui.SearchField(q).Placeholder(t.PhoneAsk).Label(t.PhoneAsk).Style(s.Height(40))
			ui.DynamicOn(func() string { return strings.TrimSpace(q.Get()) }, func(term string) {
				if term == "" {
					ui.Text(t.Ask).Style(small)
					ui.Text(t.PhoneScope).Style(small)
					return
				}
				button(t.Answer, nil, plain, func() { p.push(&memoryVisit{by: "answer", query: term}) }).Style(s.Height(42))
				p.read(&memoryVisit{by: "look", query: term})
			})
		}
	})
	ui.Watch(open.Get, func(on, _ bool) {
		if !on {
			current.Set(nil)
		}
	})
	mobile.Sheet(open, mobile.SheetOptions{Detents: []float32{1}}, func() {
		button(t.Back, icons.ChevronLeft, bare, func() {
			if v := current.Peek(); v != nil && v.prev != nil {
				current.Set(v.prev)
			} else {
				open.Set(false)
			}
		}).Style(s.Height(42), s.AlignSelf(s.Start), s.NoShrink(true))
		ui.DynamicOn(current.Get, func(v *memoryVisit) {
			if v == nil {
				return
			}
			// The card owns a scroll view and needs the remaining height of the sheet.
			if v.by == "person" {
				p.folkSheet(v.key)
				return
			}
			ui.ScrollView().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
				ui.Column().Style(s.Padding(4, 16, 36, 16), s.Gap(12)).Children(func() { p.read(v) })
			})
		})
	})
}

func (p *phoneShelf) detail(id string) { p.push(&memoryVisit{by: "detail", key: id}) }
func (p *phoneShelf) focus(kind, key string) {
	if key != "" && p.allowedNode(kind) {
		p.push(&memoryVisit{by: "map", kind: kind, key: key})
	}
}

func (p *phoneShelf) allowedNode(kind string) bool {
	return kind == "matter" || kind == "word" || kind == "project" || kind == "person"
}

func (p *phoneShelf) follow(kind, key string) {
	switch {
	case kind == "matter":
		p.detail(key)
	case kind == "person" && p.snap.Peek().Folks:
		p.push(&memoryVisit{by: "person", key: key})
	default:
		p.focus(kind, key)
	}
}

func (p *phoneShelf) read(v *memoryVisit) {
	t := p.T.Memory
	if v.by == "answer" {
		ui.Text(v.query).Style(heading)
	}
	if v.page != nil {
		p.showVisit(v)
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	failed := ui.NewSignal("")
	ready := ui.NewSignal(false)
	load := func() {
		failed.Set("")
		go func() {
			if v.by == "look" && !typed(ctx, v.query) {
				return
			}
			x, err := p.service.Library(ctx, v.by, v.key, v.kind, v.query, 0)
			p.post(func() {
				if ctx.Err() != nil {
					return
				}
				if err != nil {
					failed.Set(p.words(err))
					return
				}
				v.page = &x
				ready.Set(true)
			})
		}()
	}
	load()
	ui.Show(func() bool { return !ready.Get() && failed.Get() == "" }, func() {
		ui.Spinner().Style(s.Width(18), s.Height(18))
		if v.by == "answer" {
			ui.Text(t.Answering).Style(small)
		}
	})
	ui.Show(func() bool { return failed.Get() != "" }, func() {
		ui.Text(failed.Get).Style(small)
		button(p.T.Net.TryAgain, icons.RefreshCw, plain, load)
	})
	ui.Show(ready.Get, func() { p.showVisit(v) })
}

func (p *phoneShelf) showVisit(v *memoryVisit) {
	t, x := p.T.Memory, v.page
	switch v.by {
	case "detail":
		p.story(x.Thing)
	case "map":
		p.memoryMap(x.Around)
	case "look":
		p.results(t.Found, x.Hits.Hits)
	case "answer":
		ui.Text(cmp.Or(x.Said.Text, t.NoAnswer)).Style(strong).Selectable()
		if len(x.Said.From) > 0 {
			p.results(t.From, x.Said.From)
		}
	}
}

func phoneOrigins(list []desk.Whence) []desk.Whence {
	return slices.DeleteFunc(slices.Clone(list), func(o desk.Whence) bool { return o.Kind != "report" || o.Made == "said" })
}

func (p *phoneShelf) results(title string, hits []desk.Hit) {
	t := p.T.Memory
	found, weak := false, false
	for _, h := range hits {
		if !p.allowedNode(h.Kind) {
			continue
		}
		if !found {
			caption(title)
			found = true
		}
		if h.Weak && !weak {
			caption(t.Weak)
			weak = true
		}
		p.link(h.Kind, h.Ref, h.Title, h.Line, h.At.Time, h.Origins)
	}
	if !found {
		ui.Text(t.NotFound).Style(small)
	}
}

func (p *phoneShelf) link(kind, key, name, note string, at time.Time, origins []desk.Whence) {
	t := p.T.Memory
	name = cmp.Or(name, t.Kind[kind])
	body := func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(3)).Children(func() {
			ui.Text(name).Style(strong)
			ui.Text(func() string { return dotted(t.Kind[kind], p.ago(at)()) }).Style(small)
			if note != "" {
				ui.Text(note).Style(normal)
			}
			p.originLine(phoneOrigins(origins))
		})
	}
	if key == "" {
		body()
		return
	}
	pressable(name, func() { p.follow(kind, key) }, func() { body(); ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.NoShrink(true)) })
}

func (p *phoneShelf) story(x desk.Thing) {
	t := p.T.Memory
	if x.ID == "" {
		ui.Text(t.NotFound).Style(small)
		return
	}
	ui.Text(x.Title).Style(heading).Selectable()
	state := t.Going
	if x.State == "done" {
		state = t.Done
	} else {
		if x.Waits != "" {
			state = p.waitsFor(x.Waits)
		} else if x.State == "waits" {
			state = t.PhoneWaiting
		}
		if x.Quiet {
			state = dotted(state, t.Quiet)
		}
	}
	ui.Text(state).Style(small)
	edit := p.snap.Peek().PhoneEdit
	if edit {
		p.phoneMatterActions(x.ID, x.Title)
	}
	button(t.OpenMap, icons.Brain, plain, func() { p.focus("matter", x.ID) })
	if x.Outcome != "" {
		caption(t.Came)
		ui.Text(x.Outcome).Style(strong).Selectable()
	}
	if len(x.Steps) > 0 {
		caption(t.Steps)
		ui.Column().Style(card, s.NoShrink(true)).Children(func() {
			for i, step := range x.Steps {
				if i > 0 {
					line()
				}
				ui.Column().Style(s.Padding(12), s.Gap(4)).Children(func() {
					date := ""
					if !step.At.IsZero() {
						date = step.At.Local().Format(time.DateOnly)
					}
					ui.Text(date).Style(small)
					ui.Text(step.Text).Style(normal).Selectable()
					if edit && step.Apart && step.ID != "" {
						button(t.Split, nil, bare, func() {
							p.phoneEdit(desk.Action{Do: desk.SplitThing, ID: x.ID, Text: step.ID, Name: cmp.Or(step.Text, date, x.Title)})
						}).Label(t.Split+" "+step.Text).Style(s.Height(44), s.AlignSelf(s.Start)).Disabled(p.locked)
					}
				})
			}
		})
	}
	if origins := phoneOrigins(slices.Concat(x.Origins, x.FollowUp)); len(origins) > 0 {
		caption(t.Whence.From)
		for _, o := range origins {
			ui.Text(func() string { return p.originOf(o) }).Style(small)
		}
	}
	links := slices.Concat(x.Links, x.Words)
	for _, person := range x.People {
		if !slices.ContainsFunc(links, func(l desk.Tie) bool { return l.Kind == "person" && (l.ID == person.ID || l.Ref == person.ID) }) {
			links = append(links, desk.Tie{Kind: "person", ID: person.ID, Name: person.Name})
		}
	}
	for _, group := range []struct{ kind, title string }{{"person", t.People}, {"matter", t.Linked}, {"word", t.Words}} {
		first := true
		for _, l := range links {
			if l.Kind != group.kind && !(group.kind == "word" && l.Kind == "project") {
				continue
			}
			if first {
				caption(group.title)
				first = false
			}
			key := l.Ref
			if l.Kind == "person" || l.Kind == "matter" {
				key = cmp.Or(l.ID, l.Ref)
			}
			p.link(l.Kind, key, l.Name, t.Why[l.Why], l.At, nil)
		}
	}
}
