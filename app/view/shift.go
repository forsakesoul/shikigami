package view

import (
	"cmp"
	"context"
	"crypto/rand"
	"errors"
	"log"
	"slices"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/pair"
)

// settles is how long a change that somebody else has under way is left alone.
const settles = 30 * time.Second

// change is on-call about to move, as the user is asked about it. Without from
// this Mac begins by itself, whatever those in lost do.
type change struct {
	from, to   *Model
	move, stay []desk.Shift
	lost       []pair.Other
}

func shiftKey(d desk.Shift) string { return string(d.App) + " " + d.Who }

// duties is the accounts of a Mac that can be seen.
func (m *Model) duties() []desk.Shift {
	x := m.snap.Get()
	if m.phase.Get() != ready {
		return nil
	}
	return x.Duty
}

func same(list []desk.Shift, d desk.Shift) (desk.Shift, bool) {
	i := slices.IndexFunc(list, d.Same)
	if i < 0 {
		return desk.Shift{}, false
	}
	return list[i], true
}

// models is this Mac's and those of the others, in their order.
func (m *Model) models() []*Model {
	r := m.root()
	out := []*Model{r}
	for _, o := range r.others.Get() {
		if f := r.fars[o.ID]; f != nil {
			out = append(out, f.m)
		}
	}
	return out
}

// toHere is what would move from another Mac to this one, or why it cannot.
func (m *Model) toHere(from *Model) (c change, why string) {
	c = change{from: from, to: m}
	t := m.T.Macs
	for _, d := range from.dutyOf() {
		x, ok := same(m.duties(), d)
		switch {
		case !ok:
			c.stay = append(c.stay, d)
		case d.Mac == "":
			why = t.Outdated(from.name())
		case x.Mac == "":
			why = t.Outdated(m.name())
		case !x.Can:
			c.stay = append(c.stay, d)
			why = t.Unfit(m.name())
		default:
			c.move = append(c.move, d)
		}
	}
	if len(c.move) > 0 {
		why = ""
	}
	return c, why
}

// offer is what a Mac on standby can do about it: take over from one that is on
// call, or begin although another cannot be reached.
func (m *Model) offer() (c change, why string) {
	r := m.root()
	if !m.standby() || r.changing.Get() != "" {
		return c, ""
	}
	mine := m.duties()
	for _, p := range m.models() {
		if p != m && slices.ContainsFunc(p.dutyOf(), func(d desk.Shift) bool { _, ok := same(mine, d); return ok }) {
			return m.toHere(p)
		}
	}
	c.to = m
	for _, o := range r.others.Get() {
		if f := r.fars[o.ID]; f != nil && f.m != m && f.m.phase.Get() == failed {
			c.lost = append(c.lost, o)
		}
	}
	for _, d := range mine {
		// Without Moving it has nothing of its own. What was seen last counts.
		var seen time.Time
		for _, o := range c.lost {
			if x, on := o.On[shiftKey(d)]; on && !o.Seen.Before(seen) {
				d.Scope, seen = x, o.Seen
			}
		}
		if _, known := d.Reach(); known && d.Can && d.Mac != "" && len(c.lost) > 0 {
			c.move = append(c.move, d)
		}
	}
	return c, ""
}

// unknown: one that cannot be reached may be on call, and nobody noted for which
// chats. The user chooses them then: this Mac does not take more than it was
// told to.
func (c change) unknown() bool {
	return len(c.move) == 0 && slices.ContainsFunc(c.lost, func(o pair.Other) bool { return o.Seen.IsZero() || len(o.On) > 0 })
}

// takeOver is the button for it, beside how things are.
func (m *Model) takeOver() {
	t, r := m.T.Macs, m.root()
	ui.DynamicOn(func() string {
		c, why := m.offer()
		switch {
		case why != "":
			return why
		case c.unknown():
			return "choose"
		case len(c.move) == 0:
			return ""
		case c.from == nil:
			return "alone"
		}
		return "take"
	}, func(k string) {
		ask := func() { c, _ := m.offer(); r.propose(c) }
		switch k {
		case "":
		case "take":
			button(t.Here, nil, primary, ask).Disabled(m.locked)
		case "alone":
			button(t.Alone, nil, plain, ask).Disabled(m.locked)
		case "choose":
			button(m.T.CoverChat, nil, plain, m.toAll)
		default:
			ui.Text(k).Style(small, s.MaxWidth(220))
		}
	})
}

// propose has the user agree to a change first.
func (m *Model) propose(c change) {
	if len(c.move) > 0 {
		m.relief.Set(&c)
	}
}

// halfway is a change that nobody has brought to an end, and the Mac it goes
// to, or nil if that one cannot be seen.
func (m *Model) halfway() (from, to *Model, d desk.Shift) {
	all := m.models()
	for _, p := range all {
		for _, d := range p.duties() {
			if d.Moving == nil {
				continue
			}
			var to *Model
			for _, q := range all {
				if x, ok := same(q.duties(), d); ok && x.Mac == d.Moving.To.ID {
					to = q
				}
			}
			return p, to, d
		}
	}
	return nil, nil, desk.Shift{}
}

// changeNote says that on-call is on its way, or that it got stuck.
func (m *Model) changeNote() {
	t, r := m.T.Macs, m.root()
	type note struct{ title, sub string }
	ui.DynamicOn(func() note {
		if to := r.changing.Get(); to != "" {
			return note{t.Moving(to), t.MovingSub}
		}
		from, to, d := m.halfway()
		switch {
		case from == nil:
			return note{}
		case to == nil:
			return note{t.Half, t.HalfLost(d.Moving.To.Name)}
		case r.now.Get().Sub(d.Moving.At) < settles:
			return note{t.Moving(to.name()), t.MovingSub}
		}
		if x, _ := same(to.duties(), d); x.On || slices.Contains(x.Took, d.Moving.ID) {
			return note{}
		}
		return note{t.Half, t.HalfSub}
	}, func(x note) {
		if x.title != "" {
			amberNote(x.title, x.sub, nil)
		}
	})
}

// amberNote is a line that the user should not miss, with buttons or nil.
func amberNote(title, sub string, control func()) {
	ui.Row().Style(s.Padding(12, 16), s.Gap(12), s.Radius(10), s.Background(amberTint), s.NoShrink(true), s.Align(s.Center)).Children(func() {
		glyph(icons.CircleAlert, toneWait, 32)
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
			ui.Text(title).Style(strong)
			ui.Text(sub).Style(small)
		})
		if control != nil {
			control()
		}
	})
}

// unsettled: something has to be brought to an end, so the others stay
// connected.
func (m *Model) unsettled() bool {
	return ui.Untrack(func() bool { from, _, _ := m.halfway(); return from != nil || m.changing.Get() != "" })
}

// endShift brings to an end what was cut off, also what was begun on another Mac:
// every step can be sent again. It looks after each new state of any of them.
func (m *Model) endShift() {
	if m.changing.Peek() != "" || time.Since(m.shifted) < settles {
		return
	}
	ui.Untrack(func() bool {
		from, to, d := m.halfway()
		if from == nil {
			m.cutOff = ""
		} else if to != nil {
			// Already answering other chats is not a receipt for this move.
			if x, _ := same(to.duties(), d); slices.Contains(x.Took, d.Moving.ID) {
				m.shifted = time.Now()
				svc := from.svc
				go func() {
					_, _ = svc.Shift(context.Background(), desk.ShiftStep{Do: "done", App: d.App, Who: d.Who, ID: d.Moving.ID})
				}()
				return true
			}
			// By this Mac's own clock: theirs may differ.
			if m.cutOff != d.Moving.ID {
				m.cutOff, m.since = d.Moving.ID, time.Now()
			} else if time.Since(m.since) >= settles {
				m.shiftOver(change{from: from, to: to, move: []desk.Shift{d}})
				return true
			}
		}
		m.collect()
		return true
	})
}

// collect stops those that could not be reached when the user chose another.
func (m *Model) collect() {
	for _, o := range m.others.Get() {
		f := m.fars[o.ID]
		if len(o.Stop) == 0 || f == nil || f.m.phase.Get() != ready {
			continue
		}
		on := slices.DeleteFunc(f.m.dutyOf(), func(d desk.Shift) bool { return !slices.Contains(o.Stop, shiftKey(d)) })
		if len(on) == 0 {
			m.shifted = time.Now()
			m.carry(func() error { return m.Macs.Owe(o.ID, nil) })
			return
		}
		for _, p := range m.models() {
			if p == f.m {
				continue
			}
			c, _ := p.toHere(f.m)
			c.move = slices.DeleteFunc(c.move, func(d desk.Shift) bool {
				x, _ := same(p.dutyOf(), d)
				return !x.On || !slices.Contains(o.Stop, shiftKey(d))
			})
			if len(c.move) > 0 {
				m.shiftOver(c)
				return
			}
		}
	}
}

// shiftOver does it, one account after the other.
func (m *Model) shiftOver(c change) {
	if len(c.move) == 0 || m.changing.Peek() != "" {
		return
	}
	t, to := m.T.Macs, ui.Untrack(c.to.name)
	mac, _ := same(ui.Untrack(c.to.duties), c.move[0])
	m.changing.Set(to)
	svc, first := c.to.svc, (desk.Service)(nil)
	was := ""
	if c.from != nil {
		first, was = c.from.svc, ui.Untrack(c.from.name)
	}
	go func() {
		var missing []string
		var bad error
		if first == nil {
			// Record how to stop the unreachable Macs before starting a second responder.
			var stop []string
			for _, d := range c.move {
				stop = append(stop, shiftKey(d))
			}
			for _, o := range c.lost {
				if err := m.Macs.Owe(o.ID, stop); err != nil {
					m.post(func() { m.changing.Set(""); m.fail(err) })
					return
				}
			}
		}
		for _, d := range c.move {
			step := desk.ShiftStep{App: d.App, Who: d.Who}
			if first == nil {
				step.Do, step.Cover = "alone", d.Scope
				got, err := svc.Shift(context.Background(), step)
				missing = append(missing, got.Missing...)
				if err != nil {
					bad = err
				}
				continue
			}
			step.ID, step.To = rand.Text(), &desk.Mac{ID: mac.Mac, Name: to}
			if d.Moving != nil {
				step.ID = d.Moving.ID
			}
			names, err := desk.MoveShift(context.Background(), first, svc, step)
			missing = append(missing, names...)
			if err != nil {
				bad = err
				log.Println("on-call to another Mac:", err)
			}
		}
		m.post(func() {
			m.shifted = time.Now()
			m.changing.Set("")
			switch {
			case bad == nil && len(missing) > 0:
				m.say(ui.Toast{Title: t.Changed(to), Description: t.NotThere(strings.Join(missing, m.T.Todos.Joined)), Timeout: -1})
			case bad == nil:
				m.say(ui.Toast{Title: t.Changed(to)})
			case errors.Is(bad, desk.ErrKept):
				m.say(ui.Toast{Title: t.Kept(was), Type: "error"})
			case errors.Is(bad, desk.ErrHalfway): // changeNote has it
			default:
				m.fail(bad)
			}
		})
	}()
}

// reach is which chats would be looked after, in words.
func (m *Model) reach(d desk.Shift) string {
	r, _ := d.Reach()
	names := func(list []struct{ Chat, Name string }) string {
		var out []string
		for _, x := range list {
			out = append(out, cmp.Or(x.Name, x.Chat))
		}
		return strings.Join(out, m.T.Todos.Joined)
	}
	switch t := m.T.Macs; {
	case !r.All:
		return t.Covers(names(r.Targets))
	case len(r.Off) > 0:
		return t.CoversBut(names(r.Off))
	default:
		return t.CoversAll
	}
}

// reliefDialog is the question before it.
func (m *Model) reliefDialog() {
	ui.DialogFor(m.relief, func(c *change, panel ui.Element) {
		t := m.T.Macs
		join := func(names []string) string { return strings.Join(names, m.T.Todos.Joined) }
		to := ui.Untrack(c.to.name)
		title, yes := t.ChangeTo(to), t.ChangeYes
		var body []string
		if c.from == nil {
			var names []string
			for _, o := range c.lost {
				names = append(names, o.Called())
			}
			title, yes = t.AloneTo(to), t.AloneYes
			body = []string{t.AloneSub(join(names)), t.AloneWhat}
			for _, d := range c.move {
				app := ""
				if len(c.move) > 1 {
					app = m.T.Net.Apps[string(d.App)]
				}
				body = append(body, dotted(app, m.reach(d)))
			}
		} else {
			body = []string{t.ChangeSub(ui.Untrack(c.from.name))}
			var groups, stay []string
			for _, d := range c.move {
				groups = append(groups, d.Groups...)
			}
			for _, d := range c.stay {
				stay = append(stay, m.T.Net.Apps[string(d.App)])
			}
			if len(groups) > 0 {
				body = append(body, t.Groups(join(groups)))
			}
			if len(stay) > 0 {
				body = append(body, t.Stays(join(stay)))
			}
		}
		panel.Label(title).Style(s.Width(420), s.Padding(24), s.Radius(14))
		shut := func() { m.relief.Set(nil) }
		ui.Column().Style(s.Gap(10)).Children(func() {
			ui.Text(title).Style(heading)
			ui.ScrollView().Style(s.MaxHeight(320)).Children(func() { // it can be many chats
				ui.Column().Style(s.Gap(10)).Children(func() {
					for _, x := range body {
						ui.Text(x).Style(normal, s.TextColor(s.Palette.TextMuted))
					}
				})
			})
			ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(8, 0, 0, 0)).Children(func() {
				button(m.T.Cancel, nil, plain, shut).Focus()
				button(yes, nil, primary, func() {
					shut()
					m.shiftOver(*c)
				})
			})
		})
	})
}
