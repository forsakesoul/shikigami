package view

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

// KeptTalk is where a phone puts the conversation, for when the Mac cannot be
// reached.
type KeptTalk interface {
	Load() (list []desk.Spoken, at time.Time)
	Save(list []desk.Spoken, at time.Time)
	Clear()
}

// outgoing is a sentence on its way to the Mac. It goes there again only when
// the user says so, and under the same ID.
type outgoing struct {
	id, said string
	at       time.Time
	do       desk.Verb // Say or Hear
	unsent   bool
}

// sendFor is how long a sentence may take to get to the Mac. Nothing is done
// long after it was said.
const sendFor = 15 * time.Second

// talks tells that there is a conversation to show.
func (m *Model) talks() bool {
	if m.snap.Get().Talk != nil {
		return true
	}
	if m.phase.Get() != failed || m.KeptTalk == nil || m.Demo {
		return false
	}
	_, at := m.KeptTalk.Load()
	return !at.IsZero()
}

func (m *Model) keepTalk(t *desk.Assist) {
	if t == nil {
		return
	}
	m.outbox.Update(func(l []outgoing) []outgoing {
		return slices.DeleteFunc(slices.Clone(l), func(o outgoing) bool {
			return slices.ContainsFunc(t.Entries, func(e desk.Spoken) bool { return e.ID == o.id })
		})
	})
	if m.KeptTalk == nil || m.Demo {
		return
	}
	if was, at := m.KeptTalk.Load(); time.Since(at) >= time.Minute || !reflect.DeepEqual(was, t.Entries) {
		m.KeptTalk.Save(t.Entries, time.Now())
	}
}

// tell says something to the assistant.
func (m *Model) tell(text string) { m.tellAs(desk.Say, text) }

func (m *Model) tellAs(do desk.Verb, text string) (id string) {
	if text = strings.TrimSpace(text); text == "" {
		return ""
	}
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	o := outgoing{id: hex.EncodeToString(b), said: text, at: time.Now(), do: do}
	m.outbox.Update(func(l []outgoing) []outgoing { return append(slices.Clone(l), o) })
	m.send(o)
	return o.id
}

func (m *Model) send(o outgoing) {
	mark := func(unsent bool) {
		m.outbox.Update(func(l []outgoing) []outgoing {
			l = slices.Clone(l)
			for i := range l {
				if l[i].id == o.id {
					l[i].unsent = unsent
				}
			}
			return l
		})
	}
	mark(false)
	ctx, cancel := context.WithTimeout(context.Background(), sendFor)
	go func() {
		defer cancel()
		_, err := m.svc.Do(ctx, desk.Action{Do: o.do, ID: o.id, Text: o.said})
		m.post(func() {
			if err != nil {
				mark(true)
			}
		})
	}()
}

// remark is a row of the conversation: an entry, or what is still on its way.
type remark struct {
	desk.Spoken
	out *outgoing
}

func (r remark) key() string {
	if r.out != nil {
		return r.ID + strconv.FormatBool(r.out.unsent)
	}
	steps := ""
	for _, x := range r.Steps {
		steps += fmt.Sprint(x.Do, x.App, x.Name, x.Ms != nil, x.Late)
	}
	return r.ID + r.State + steps + fmt.Sprint(r.Parts)
}

// assist is the conversation with the assistant, on the Mac and on a phone.
func (m *Model) assist() {
	t := m.T.Assist
	far := func() bool { return m.phase.Get() == failed }
	kept, at := []desk.Spoken(nil), time.Time{}
	if ui.Untrack(far) && m.KeptTalk != nil {
		kept, at = m.KeptTalk.Load()
	}
	all := func() (out []remark) {
		list := kept
		if x := m.snap.Get().Talk; x != nil {
			list = x.Entries
		}
		for _, e := range list {
			out = append(out, remark{Spoken: e})
		}
		for _, o := range m.outbox.Get() {
			out = append(out, remark{desk.Spoken{ID: o.id, Said: o.said, At: o.at}, &o})
		}
		return out
	}
	m.column(t.Title, nil)
	ui.Show(far, func() {
		inPage().Children(func() {
			ui.Row().Style(s.Padding(10, 14), s.Gap(10), s.Radius(10), s.Background(quiet)).Children(func() {
				ui.Icon(icons.Unplug).Style(s.Width(16), s.Height(16), s.TextColor(gray), s.NoShrink(true))
				ui.Text(func() string { return t.Old(m.ago(at)()) }).Style(small, s.Grow(1), s.MinWidth(0))
				button(m.T.Failures[desk.Far].Fix, nil, bare, m.Reload)
			})
		})
	})
	// Going on here while another Mac is on call would answer people twice.
	ui.Show(func() bool { p, _ := m.twice(); return !far() && (p != nil || m.root().changing.Get() != "") }, func() {
		inPage().Children(m.twiceNote)
	})
	ui.DynamicOn(func() bool { return len(all()) == 0 }, func(none bool) {
		if none {
			nothing(icons.Sparkles, t.Hello, t.HelloSub, nil)
			return
		}
		ui.List(all, remark.key, func(r remark, _ ui.ListRow) {
			inPage().Children(func() { m.remark(r, far) })
		}).FollowEnd().Style(s.Grow(1), s.MinHeight(0))
	})
	m.sayField(far)
}

// inPage is a box as wide as a page's content.
func inPage() ui.Element {
	side := float32(24)
	if onPhone {
		side = 16
	}
	return ui.Column().Style(s.Width(s.Fill), s.MaxWidth(808), s.AlignSelf(s.Center), s.Padding(6, side), s.Gap(10), s.NoShrink(true))
}

func (m *Model) sayField(far func() bool) {
	t := m.T.Assist
	shut := func() bool { return far() || m.locked.Get() }
	send := func() {
		if ui.Untrack(shut) || strings.TrimSpace(m.saying.Peek()) == "" {
			return
		}
		text := m.saying.Peek()
		if m.aloud.at.Peek() == aloudHears { // no need to wait for the pause
			m.sayAloud()
			return
		}
		m.saying.Set("")
		id := m.tellAs(desk.Say, text)
		if m.aloud.at.Peek() == aloudFixes { // corrected, so it goes on
			m.awaits(id)
			m.listen()
		}
	}
	inPage().Children(func() {
		ui.DynamicOn(func() string { return strings.Join(m.ideas(m.snap.Get()), "\n") }, func(list string) {
			if list == "" {
				return
			}
			ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
				for _, x := range strings.Split(list, "\n") {
					button(x, nil, plain, func() { m.tell(x) }).Style(s.Radius(999)).Disabled(shut)
				}
			})
		})
		m.aloudBar()
		ui.Row().Style(s.Gap(8), s.Align(s.End), s.Margin(0, 0, 8, 0)).Children(func() {
			if onPhone { // its return key makes a new line
				ui.TextArea(m.saying).OnChange(m.fixAloud).Lines(1, 5).Placeholder(t.Hint).Label(t.Hint).Disabled(shut).Style(s.Grow(1), s.MinWidth(0), s.MinHeight(0), s.Radius(18), s.Padding(8, 14))
			} else {
				ui.TextInput(m.saying).OnSubmit(send).Placeholder(t.Hint).Label(t.Hint).Disabled(shut).Style(s.Grow(1), s.MinWidth(0), s.Height(34), s.Radius(10))
			}
			m.aloudButton(shut)
			if m.Ear != nil { // the field needs the room
				ui.PrimaryButton("").Label(t.Send).OnClick(send).Style(s.Width(38), s.Height(38), s.Padding(0), s.Radius(19), s.NoShrink(true), s.Align(s.Center), s.Justify(s.Center)).
					Children(func() { ui.Icon(icons.Send).Style(s.Width(17), s.Height(17)) }).
					Disabled(func() bool { return shut() || strings.TrimSpace(m.saying.Get()) == "" })
				return
			}
			button(t.Send, icons.Send, primary, send).Style(s.NoShrink(true)).Disabled(func() bool { return shut() || strings.TrimSpace(m.saying.Get()) == "" })
		})
	})
}

func (m *Model) remark(r remark, far func() bool) {
	t := m.T.Assist
	ui.Row().Style(s.Justify(s.End)).Children(func() {
		ui.Column().Style(s.MaxWidth(s.Percent(82)), s.Gap(3), s.Align(s.End)).Children(func() {
			ui.Box().Style(s.Padding(9, 14), s.Radius(16), s.Background(s.Palette.Accent)).Children(func() {
				ui.Text(r.Said).Style(normal, s.TextColor(s.Palette.AccentText)).Selectable()
			})
			ui.Text(m.ago(r.At)).Style(small)
		})
	})
	switch {
	case r.out != nil && r.out.unsent:
		ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(8)).Children(func() {
			ui.Text(t.Unsent).Style(small)
			button(t.SendAgain, icons.RefreshCw, plain, func() { m.send(*r.out) }).Disabled(far)
		})
	case r.State == "lost":
		ui.Text(t.Lost).Style(normal)
	case r.State != "done" && len(r.Steps) > 0:
		m.stepsOf(r.Steps, true)
	case r.State != "done":
		ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
			ui.Spinner().Style(s.Width(14), s.Height(14))
			ui.Text(t.Working).Style(small)
		})
	}
	// Until the answer to a press is there, nothing more can be pressed.
	busy := ui.NewSignal(r.State != "done")
	ui.Watch(m.undone.Get, func(int, int) { busy.Set(r.State != "done") })
	shut := func() bool { return far() || m.locked.Get() || busy.Get() }
	if r.out == nil && (r.State == "done" || r.State == "lost") {
		ui.Show(func() bool { return len(m.root().others.Get()) > 0 }, func() {
			ui.Text(func() string { return t.On(m.name()) }).Style(small)
		})
	}
	if r.State == "done" || r.State == "lost" {
		m.took(r)
	}
	for i, p := range r.Parts {
		if len(p.Of) > 0 {
			ui.Text(strings.Join(p.Of, " · ")).Style(small, s.FontWeight(s.Semibold), s.Margin(6, 2, -4, 2))
		}
		m.part(p, shut, func(do desk.Verb, text string) {
			busy.Set(true)
			m.Do(desk.Action{Do: do, ID: fmt.Sprint(r.ID, ":", i), Text: text})
		})
	}
	if r.State == "working" {
		m.going(r)
	}
}

// tookLong is from when on it is said how long an answer is under way, and
// tookSome from when on it is said afterwards.
const tookLong, tookSome = 10 * time.Second, 3 * time.Second

func (m *Model) stepName(x desk.Stage) string {
	t := m.T.Assist
	switch x.Do {
	case "queue":
		return t.Queue
	case "read":
		if x.N > 0 {
			return t.Read(x.N)
		}
		return t.Reading
	case "find":
		return t.Find(m.T.Net.Apps[string(x.App)], x.Name)
	case "matter":
		return t.Matter(x.Name)
	case "help":
		return t.Help
	case "give":
		return t.Give(x.Name)
	}
	return t.Working // of a newer shikigami
}

// stepsOf are the steps that are over. brief: without how long each took.
func (m *Model) stepsOf(all []desk.Stage, brief bool) {
	t := m.T.Assist
	ui.Column().Style(s.Gap(4)).Children(func() {
		for _, x := range all {
			if x.Ms == nil {
				continue
			}
			icon, look, time, end := icons.Check, green, "", ""
			if !brief {
				time = t.Secs((*x.Ms + 500) / 1000)
			}
			if x.Late {
				icon, look, end = icons.CircleAlert, amber, t.Unfinished
			}
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				ui.Icon(icon).Style(s.Width(14), s.Height(14), s.TextColor(look), s.NoShrink(true))
				ui.Text(dotted(m.stepName(x), time, end)).Style(small, s.MinWidth(0))
			})
		}
	})
}

// going is what is done right now, below the cards that are there already.
func (m *Model) going(r remark) {
	t, now := m.T.Assist, []string(nil)
	for _, x := range r.Steps {
		if x.Ms == nil {
			now = append(now, m.stepName(x))
		}
	}
	if len(now) == 0 {
		if len(r.Steps) == 0 {
			return // said above
		}
		now = append(now, t.Working)
	}
	far := ui.NewSignal(time.Since(r.At))
	gone := false
	ui.OnCleanup(func() { gone = true })
	var tick func()
	tick = func() {
		time.AfterFunc(time.Second, func() {
			m.post(func() {
				if !gone {
					far.Set(time.Since(r.At))
					tick()
				}
			})
		})
	}
	tick()
	ui.Column().Style(s.Gap(4)).Children(func() {
		for i, x := range now {
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				ui.Spinner().Style(s.Width(14), s.Height(14), s.NoShrink(true))
				ui.Text(x).Style(small, s.Grow(1), s.MinWidth(0))
				if i == 0 {
					ui.Show(func() bool { return far.Get() >= tookLong }, func() {
						ui.Text(func() string { return t.SoFar(int(far.Get() / time.Second)) }).Style(small, digits, s.NoWrap(true), s.NoShrink(true))
					})
				}
			})
		}
	})
}

// took is one line for all that was done, which opens.
func (m *Model) took(r remark) {
	long := time.Duration(r.Took) * time.Millisecond
	late := slices.ContainsFunc(r.Steps, func(x desk.Stage) bool { return x.Late })
	if len(r.Steps) == 0 || long < tookSome && !late {
		return
	}
	open := ui.NewSignal(false)
	ui.Row().Children(func() {
		ui.DynamicOn(open.Get, func(on bool) {
			icon := icons.ChevronRight
			if on {
				icon = icons.ChevronDown
			}
			button(m.T.Assist.Took(int((long+time.Second/2)/time.Second)), icon, bare, func() { open.Set(!on) }).Style(s.Margin(0, 0, 0, -12))
		})
	})
	ui.Show(open.Get, func() { m.stepsOf(r.Steps, false) })
}

func (m *Model) part(p desk.Outcome, shut func() bool, press func(do desk.Verb, text string)) {
	t := m.T.Assist
	say := func(text string) { ui.Text(text).Style(normal).Selectable() }
	name := p.Name
	if len(p.Things) > 0 {
		name = p.Things[0].Name
	}
	of := func(all map[string]func(string) string) string {
		if fn := all[p.Act]; fn != nil {
			return fn(name)
		}
		return ""
	}
	card := boxed
	switch p.Kind {
	case "waiting":
		if p.Total == 0 {
			if p.Name != "" {
				say(t.NoneWait(p.Name))
				return
			}
			say(m.T.Waits.None)
			if len(p.Apps) > 0 {
				ui.Text(m.appNames(p.Apps)).Style(small)
			}
			return
		}
		say(m.T.Waits.Many(p.Total))
		card(func() {
			for i, x := range p.Things {
				between(func() bool { return i == 0 })
				m.stillWaits(x, shut)
			}
		})
		m.moreOf(p, m.toWaits)
	case "covered":
		for _, a := range p.Apps {
			if w := t.AllIn[a]; w != "" {
				say(w)
			}
		}
		if p.Total > 0 {
			say(t.CoveredN(p.Total))
			m.whoms(p.Things)
			m.moreOf(p, m.toAll)
		} else if len(p.Apps) == 0 {
			say(t.None)
		}
		if p.Paused {
			ui.Text(t.WhilePaused).Style(small)
		}
	case "did":
		card(func() {
			ui.Row().Style(row).Children(func() {
				glyph(icons.Check, toneGood, 32)
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
					ui.Text(of(t.Did)).Style(strong)
					if w := map[string]string{"done": t.Undone, "moved": t.Moved}[p.Undo]; w != "" {
						ui.Text(w).Style(small)
					}
				})
				if p.Undo == "can" {
					button(m.T.Undo, nil, plain, func() { press(desk.SayUndo, "") }).Label(m.T.Undo + " " + of(t.Did)).Disabled(shut)
				}
			})
		})
	case "ask":
		w := m.sureOf(p)
		if w.Title == nil {
			return
		}
		card(func() {
			ui.Column().Style(s.Padding(14, 16), s.Gap(8)).Children(func() {
				ui.Text(w.Title(name)).Style(strong)
				if p.State != "open" {
					ui.Text(map[string]string{"yes": t.Agreed, "no": t.NotDone, "late": t.Late}[p.State]).Style(small)
					return
				}
				if len(p.Things) > 0 || p.Aloud {
					var app desk.App
					if len(p.Things) > 0 {
						app = p.Things[0].App
					}
					ui.Text(w.Body(app)).Style(normal, s.TextColor(s.Palette.TextMuted))
				}
				if p.Detail != "" {
					ui.Text(p.Detail).Style(normal).Selectable()
				}
				ui.Row().Style(s.Gap(8)).Children(func() {
					button(w.Yes, nil, primary, func() { press(desk.SayYes, "") }).Disabled(shut)
					button(m.T.Cancel, nil, plain, func() { press(desk.SayNo, "") }).Disabled(shut)
				})
			})
		})
	case "date":
		if p.Draft == nil {
			return
		}
		m.dateCard(*p.Draft, p.State, shut, press)
	case "pick":
		say(t.Which(p.Name))
		note := func(x desk.Whom) string { return map[string]string{"covered": t.IsOn, "off": t.IsOff}[x.Is] }
		card(func() {
			for i, x := range p.Things {
				between(func() bool { return i == 0 })
				if p.State != "open" {
					ui.Row().Style(row).Children(func() {
						m.oneOf(x, note(x))
						if p.Pick == i+1 {
							ui.Icon(icons.Check).Style(s.Width(16), s.Height(16), s.TextColor(green), s.NoShrink(true))
						}
					})
					continue
				}
				ui.ButtonBase().Label(fmt.Sprint(i+1, " ", x.Name)).Disabled(shut).OnClick(func() { press(desk.SayPick, strconv.Itoa(i+1)) }).
					Style(row, s.Width(s.Fill), s.Justify(s.Start), s.Hover(s.Background(s.Palette.SurfaceHover))).Children(func() {
					m.oneOf(x, note(x))
					ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.TextColor(s.Palette.TextMuted), s.NoShrink(true))
				})
			}
		})
		if p.State == "late" || p.State == "no" {
			ui.Text(map[string]string{"late": t.Late, "no": t.NotDone}[p.State]).Style(small)
		}
	case "nobody":
		say(t.Nobody(p.Name))
	case "already":
		say(of(t.Already))
	case "failed":
		say(t.Failed)
	case "page":
		m.notHere(p)
	case "tap":
		say(t.Aloud.Tap)
	case "later":
		say(t.Later)
	case "state", "app", "person", "day", "due", "matter", "help", "which", "missing", "work":
		m.replied(p, shut, press)
	case "unclear":
		if p.Why == "" {
			say(t.Unclear)
			return
		}
		why := map[string]string{"slow": t.Slow, "failed": t.NoAI, "stopped": t.NoAI}[p.Why]
		if why == "" {
			why = m.T.Net.Troubles[p.Why]
		}
		say(m.ai(why))
		ui.Text(t.Instead).Style(small)
	default: // of a newer shikigami
		say(t.Newer)
	}
}

func (m *Model) moreOf(p desk.Outcome, all func()) {
	if n := p.Total - len(p.Things); n > 0 {
		ui.Row().Children(func() { button(m.T.Assist.More(n), icons.ChevronRight, bare, all) })
	}
}

// oneOf is a person or a group in a row. The snapshot knows more of most.
func (m *Model) oneOf(x desk.Whom, note string) {
	c := ui.Untrack(func() desk.Chat {
		return find(m.snap.Get().Chats, func(c desk.Chat) bool { return c.ID == x.ID && c.App == x.App })
	})
	where := m.T.Net.Apps[string(x.App)]
	if c.ID == "" {
		c = desk.Chat{ID: x.ID, App: x.App, Name: x.Name}
		face(x.Name, false, 32)
	} else {
		where = m.T.Kind(c.App, c.Scope)
		m.likeness(c, 32)
	}
	ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
		ui.Text(x.Name).Style(strong, oneLine)
		ui.Text(dotted(where, note)).Style(small)
	})
}

// stillWaits is somebody who waited when the user asked, as it is now: with
// what they wrote and the answer to it, or only that they no longer do.
func (m *Model) stillWaits(x desk.Whom, shut func() bool) {
	now := func() desk.Wait {
		return find(m.snap.Get().Waiting, func(w desk.Wait) bool { return w.ID == x.ID && w.App == x.App && w.Idle == "" })
	}
	type seen struct {
		key string
		far bool
	}
	ui.DynamicOn(func() seen { return seen{waitKey(now()), m.phase.Get() == failed} }, func(k seen) {
		if w := ui.Untrack(now); w.ID != "" {
			m.waitRow(w, k.far)
			return
		}
		note := m.T.Assist.Gone
		if k.far {
			note = ""
		}
		ui.Row().Style(row).Children(func() { m.oneOf(x, note) })
	})
}
