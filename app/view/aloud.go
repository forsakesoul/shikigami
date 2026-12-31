package view

import (
	"context"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/words"
)

// Ear turns what the user says into text, and reads answers to them, with what
// the phone has of its own. Only text comes out of it. No call waits, but Look
// and Fetch; what happens is told on the main thread.
type Ear interface {
	// Look says how a language can be understood, and asks for nothing.
	Look(ctx context.Context, lang string) (Hearing, error)
	// Fetch loads what the phone needs to understand a language by itself.
	Fetch(ctx context.Context, lang string) error
	// Listen opens the microphone, and has the system ask for it the first time.
	// Only with apple may the sound go to Apple's servers.
	// names help it to understand whom the user means; they stay on the phone.
	Listen(lang string, apple bool, names []string, told func(Heard))
	// Fresh drops what was heard so far. What comes then has the new turn.
	Fresh(turn int)
	Say(Speech)
	Hush()
	// Stop closes the microphone, and says one last thing if there is one.
	Stop(last Speech)
	// Settings shows where the user lets the app use the microphone.
	Settings()
}

// Hearing is how a language is understood: phone, fetch (by the phone, once
// that is loaded), apple (only by Apple's servers) or none.
type Hearing struct {
	How    string
	Voices []Speaker // the best first
}

// Speaker is a voice of the system. Quality is premium, enhanced or empty.
type Speaker struct{ ID, Name, Quality string }

// Speech is something to say. N tells one from the next.
type Speech struct {
	N                 int
	Text, Lang, Voice string
}

// Heard is all that was understood in a turn so far, or the number of a Speech
// that came to its end, or why the microphone closed by itself: one of
// words.Aloud.Over.
type Heard struct {
	Turn int
	Text string
	Said int
	Over string
}

// The stages of talking. Empty: it is off.
const (
	aloudOpening  = "opening"
	aloudAsk      = "ask"   // may the sound go to Apple?
	aloudFetch    = "fetch" // load the language?
	aloudFetching = "fetching"
	aloudHears    = "hears"
	aloudReads    = "reads"
	aloudNods     = "nods"  // says that it is looking, since the answer takes a while
	aloudFixes    = "fixes" // the user corrects what was heard
)

// aloudPause is how long a silence ends a sentence, and aloudIdle one after
// which nobody seems to be there.
// aloudNod is how long an answer may take without a word about it, and aloudAgain
// how soon there is no other such word.
var aloudPause, aloudIdle, aloudNod, aloudAgain = 1600 * time.Millisecond, 2 * time.Minute, 1500 * time.Millisecond, 10 * time.Second

type aloud struct {
	at, why *ui.Signal[string]
	how     *ui.Signal[Hearing]
	// unread are the sentences whose answers are still to be read.
	unread *ui.Signal[[]string]
	// voice is the ID of the one that the user chose, or empty. apple: they agreed
	// that the sound goes there. Keep keeps both.
	voice *ui.Signal[string]
	apple *ui.Signal[bool]

	run, turn, said int
	reading         string // what is being read
	cut             bool   // the user began to speak while it was read
	draft           string // what the user had written before
	pause, idle     *time.Timer
	slow            *time.Timer // the last sentence has no answer yet
	nods            int
	nodded          time.Time
}

// speaks tells whether the phone is saying something.
func (a *aloud) speaks() bool { return a.at.Peek() == aloudReads || a.at.Peek() == aloudNods }

func newAloud() aloud {
	return aloud{at: ui.NewSignal(""), why: ui.NewSignal(""), how: ui.NewSignalFunc(Hearing{}, nil), unread: ui.NewSignalFunc([]string(nil), nil), voice: ui.NewSignal(""), apple: ui.NewSignal(false)}
}

// SetAloud is what KeepAloud kept.
func (m *Model) SetAloud(voice string, apple bool) {
	m.aloud.voice.Set(voice)
	m.aloud.apple.Set(apple)
}

func (m *Model) keepAloud() {
	if m.KeepAloud != nil {
		m.KeepAloud(m.aloud.voice.Peek(), m.aloud.apple.Peek())
	}
}

func (m *Model) speech(text string) Speech {
	m.aloud.said++
	voice := m.aloud.voice.Peek()
	if !slices.ContainsFunc(m.aloud.how.Peek().Voices, func(x Speaker) bool { return x.ID == voice }) {
		voice = "" // of another language, or deleted since
	}
	return Speech{m.aloud.said, text, m.T.Locale, voice}
}

// talkAloud begins to listen, or ends it.
func (m *Model) talkAloud() {
	a := &m.aloud
	if a.at.Peek() != "" {
		m.quietAloud("", false)
		return
	}
	a.why.Set("")
	if x := m.snap.Peek().Talk; x == nil || !x.Aloud {
		a.why.Set("old")
		return
	}
	a.run++
	run, lang := a.run, m.T.Locale
	a.draft = m.saying.Peek()
	a.at.Set(aloudOpening)
	go func() {
		how, err := m.Ear.Look(context.Background(), lang)
		m.post(func() {
			if a.run != run {
				return
			}
			if err != nil {
				m.wrong(err)
				m.quietAloud("failed", false)
				return
			}
			a.how.Set(how)
			switch {
			case how.How == "none":
				m.quietAloud("none", false)
			case how.How == "fetch":
				a.at.Set(aloudFetch)
			case how.How == "apple" && !a.apple.Peek():
				a.at.Set(aloudAsk)
			default:
				m.listen()
			}
		})
	}()
}

func (m *Model) fetchAloud() {
	a := &m.aloud
	run, lang := a.run, m.T.Locale
	a.at.Set(aloudFetching)
	go func() {
		err := m.Ear.Fetch(context.Background(), lang)
		m.post(func() {
			if a.run != run {
				return
			}
			if err != nil {
				m.wrong(err)
				m.quietAloud("load", false)
				return
			}
			m.listen()
		})
	}()
}

func (m *Model) listen() {
	a := &m.aloud
	a.run++
	a.turn, a.cut = a.turn+1, false
	run := a.run
	m.saying.Set("")
	a.at.Set(aloudHears)
	m.awake()
	// The sound goes to Apple only where the user agreed to it, whatever Look said.
	var names []string
	for _, c := range m.snap.Peek().Chats {
		if c.Name != "" && len(names) < 100 {
			names = append(names, c.Name)
		}
	}
	m.Ear.Listen(m.T.Locale, a.apple.Peek() && a.how.Peek().How == "apple", names, func(x Heard) {
		if a.run == run {
			m.hears(x)
		}
	})
	m.Ear.Fresh(a.turn)
}

// awake puts off the end that comes when nobody says anything.
func (m *Model) awake() {
	a, run := &m.aloud, m.aloud.run
	if a.idle != nil {
		a.idle.Stop()
	}
	a.idle = time.AfterFunc(aloudIdle, func() {
		m.post(func() {
			if a.run == run && a.at.Peek() == aloudHears && len(a.unread.Peek()) == 0 {
				m.quietAloud("quiet", true)
			}
		})
	})
}

func (m *Model) hears(x Heard) {
	a := &m.aloud
	switch {
	case x.Over != "":
		m.quietAloud(x.Over, x.Over == "net")
		return
	case x.Said != 0:
		if x.Said == a.said && a.speaks() {
			m.readOn()
		}
		return
	case x.Turn != a.turn || a.at.Peek() != aloudHears && !a.speaks():
		return
	}
	text := strings.TrimSpace(x.Text)
	if a.speaks() {
		if echoes(text, a.reading) {
			return
		}
		m.Ear.Hush()
		a.at.Set(aloudHears)
		a.cut = true
	}
	if a.cut {
		text = pastEcho(text, a.reading)
	}
	if text == m.saying.Peek() {
		return
	}
	// The full stop comes a second after the last word. It is not one.
	same := a.pause != nil && letters(text) == letters(m.saying.Peek())
	m.saying.Set(text)
	m.awake()
	if same {
		return
	}
	if a.pause != nil {
		a.pause.Stop()
	}
	run, turn := a.run, a.turn
	a.pause = time.AfterFunc(aloudPause, func() {
		m.post(func() {
			if a.run == run && a.turn == turn && a.at.Peek() == aloudHears && letters(m.saying.Peek()) == letters(text) {
				m.sayAloud()
			}
		})
	})
}

// sayAloud sends what was heard.
func (m *Model) sayAloud() {
	a, text := &m.aloud, m.saying.Peek()
	cut := a.cut
	m.saying.Set("")
	m.fresh()
	if bare := letters(text); bare == "" || cut && hush.MatchString(bare) {
		m.readNext()
		return
	}
	m.awaits(m.tellAs(desk.Hear, text))
}

// awaits has the answer to a sentence read once it is there.
func (m *Model) awaits(id string) {
	a := &m.aloud
	a.unread.Update(func(l []string) []string { return append(slices.Clone(l), id) })
	if a.slow != nil {
		a.slow.Stop()
	}
	run := a.run
	a.slow = time.AfterFunc(aloudNod, func() {
		m.post(func() {
			if a.run == run {
				m.nod(id)
			}
		})
	})
}

// nod says that it is looking, once for a sentence and never over the user. It
// says so only of what has got to the Mac: with that out of reach it is not.
func (m *Model) nod(id string) {
	a, words, x := &m.aloud, m.T.Assist.Aloud.Nods, m.snap.Peek().Talk
	if x == nil || a.at.Peek() != aloudHears || m.saying.Peek() != "" || !slices.Contains(a.unread.Peek(), id) || time.Since(a.nodded) < aloudAgain {
		return
	}
	if e := find(x.Entries, func(e desk.Spoken) bool { return e.ID == id }); e.State != "asked" && e.State != "working" {
		return
	}
	a.reading, a.nodded = words[a.nods%len(words)], time.Now()
	a.nods++
	a.at.Set(aloudNods)
	m.Ear.Say(m.speech(a.reading))
}

func (m *Model) fresh() {
	m.aloud.turn++
	m.aloud.cut = false
	m.Ear.Fresh(m.aloud.turn)
}

// readOn is after something was read to its end.
func (m *Model) readOn() {
	m.fresh()
	m.aloud.at.Set(aloudHears)
	m.awake()
	m.readNext()
}

// readNext reads the next answer, unless the user is speaking.
func (m *Model) readNext() {
	a := &m.aloud
	if a.at.Peek() != aloudHears || m.saying.Peek() != "" {
		return
	}
	for i, id := range a.unread.Peek() {
		text := ""
		if o := find(m.outbox.Peek(), func(o outgoing) bool { return o.id == id }); o.unsent {
			text = m.T.Assist.Unsent
		} else if x := m.snap.Peek().Talk; x != nil {
			if e := find(x.Entries, func(e desk.Spoken) bool { return e.ID == id }); e.State == "done" || e.State == "lost" {
				text = m.outLoud(e)
			}
		}
		if text == "" {
			continue
		}
		a.unread.Set(slices.Delete(slices.Clone(a.unread.Peek()), i, i+1))
		a.reading = text
		a.at.Set(aloudReads)
		m.Ear.Say(m.speech(text))
		return
	}
}

// fixAloud stops listening, for the user to correct what was heard.
func (m *Model) fixAloud() {
	if at := m.aloud.at.Peek(); at != aloudHears && !m.aloud.speaks() {
		return
	}
	m.aloud.run++
	m.aloud.at.Set(aloudFixes)
	m.Ear.Stop(Speech{})
}

// quietAloud ends it. why is told on the screen, and with tell read out too,
// for whoever does not look at it.
func (m *Model) quietAloud(why string, tell bool) {
	a := &m.aloud
	was := a.at.Peek()
	if was == "" {
		return
	}
	a.run++
	for _, t := range []*time.Timer{a.pause, a.idle, a.slow} {
		if t != nil {
			t.Stop()
		}
	}
	a.at.Set("")
	a.why.Set(why)
	a.unread.Set(nil)
	if m.saying.Peek() == "" {
		m.saying.Set(a.draft)
	}
	a.draft = ""
	last := Speech{}
	if tell {
		last = m.speech(m.T.Assist.Aloud.Over[why])
	}
	m.Ear.Stop(last)
}

// watchAloud is on for as long as the app's window is.
func (m *Model) watchAloud() {
	if m.Ear == nil {
		return
	}
	a := &m.aloud
	ui.Watch(func() string {
		key := ""
		for _, id := range a.unread.Get() {
			key += id
			for _, o := range m.outbox.Get() {
				if o.id == id && o.unsent {
					key += "!"
				}
			}
			if x := m.snap.Get().Talk; x != nil {
				key += find(x.Entries, func(e desk.Spoken) bool { return e.ID == id }).State
			}
		}
		return key
	}, func(string, string) { m.readNext() })
	ui.Watch(m.page.Get, func(p, _ string) {
		if p != pageAssist {
			m.quietAloud("", false)
		}
	})
	ui.Watch(m.phase.Get, func(p, _ phase) {
		if p != ready {
			m.quietAloud("far", p == failed)
		}
	})
	ui.Watch(m.spoken.Get, func(string, string) { m.quietAloud("", false) })
}

// hush are words that only end the reading. To the assistant "stop" would be
// something to do.
var hush = regexp.MustCompile("^(?:停(?:一下|下来?)?|别(?:说|念|读)了?|不(?:用|要)(?:说|念|读)了?|够了|好了?|知道了|stop(?:it|talking|reading)?|enough|ok(?:ay)?|quiet|止めて|とめて|やめて|もういい|ストップ|para|basta|vale|ya)$")

// letters is a text without what nobody hears.
func letters(text string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, text)
}

// echoes tells that the microphone heard the phone itself, and not the user.
// The system takes most of that out, but not all of it on every phone.
func echoes(heard, reading string) bool {
	h, all := []rune(letters(heard)), letters(reading)
	if len(h) < 2 || strings.Contains(all, string(h)) {
		return true
	}
	same := 0
	for i := range len(h) - 1 {
		if strings.Contains(all, string(h[i:i+2])) {
			same++
		}
	}
	return same*10 >= (len(h)-1)*7
}

// pastEcho is what the user said after the beginning that was still the phone.
func pastEcho(heard, reading string) string {
	r, all := []rune(heard), letters(reading)
	for i := len(r); i > 0; i-- {
		if x := letters(string(r[:i])); len([]rune(x)) >= 4 && strings.Contains(all, x) {
			return strings.TrimLeftFunc(string(r[i:]), func(c rune) bool { return !unicode.IsLetter(c) && !unicode.IsDigit(c) })
		}
	}
	return heard
}

// outLoud is an answer in sentences, shorter than what the screen shows. What
// others wrote is not in it: somebody may stand beside the user.
func (m *Model) outLoud(e desk.Spoken) string {
	t := m.T.Assist
	if e.State == "lost" {
		return t.Lost
	}
	var out []string
	for _, p := range e.Parts {
		for _, x := range m.partAloud(p) {
			if x = strings.TrimSpace(x); x == "" {
				continue
			}
			if last, _ := utf8.DecodeLastRuneInString(x); !strings.ContainsRune("。.？?！!…", last) {
				x += t.Aloud.Stop
			}
			out = append(out, x)
		}
	}
	return strings.Join(out, t.Aloud.Gap)
}

func (m *Model) partAloud(p desk.Outcome) []string {
	t, name := m.T.Assist, p.Name
	if len(p.Things) > 0 {
		name = p.Things[0].Name
	}
	say := func(x ...string) []string { return x }
	of := func(all map[string]func(string) string) []string {
		if fn := all[p.Act]; fn != nil {
			return say(fn(name))
		}
		return nil
	}
	names := func(most int) string {
		var all []string
		for _, x := range p.Things[:min(len(p.Things), most)] {
			all = append(all, x.Name)
		}
		return strings.Join(all, t.Between)
	}
	app := m.appNames(p.Apps)
	switch p.Kind {
	case "waiting":
		switch {
		case p.Total > 0:
			return say(m.T.Waits.Many(p.Total), names(3))
		case p.Name != "":
			return say(t.NoneWait(p.Name))
		}
		return say(m.T.Waits.None)
	case "covered":
		var out []string
		for _, a := range p.Apps {
			out = append(out, t.AllIn[a])
		}
		if p.Total > 0 {
			out = append(out, t.CoveredN(p.Total), names(3))
		} else if len(p.Apps) == 0 {
			out = append(out, t.None)
		}
		if p.Paused {
			out = append(out, t.WhilePaused)
		}
		return out
	case "did":
		return of(t.Did)
	case "ask":
		if w := m.sureOf(p); w.Title != nil {
			return say(w.Title(name), t.Aloud.OnScreen)
		}
	case "pick":
		return say(t.Which(p.Name), names(5))
	case "date":
		if p.Draft != nil {
			return say(p.Draft.Title, m.when(p.Draft.When), t.Aloud.OnScreen)
		}
	case "nobody":
		return say(t.Nobody(p.Name))
	case "already":
		return of(t.Already)
	case "failed":
		return say(t.Failed)
	case "tap":
		return say(t.Aloud.Tap)
	case "page":
		return say(t.Page)
	case "later":
		return say(t.Later)
	case "state":
		is := t.Is[p.Is]
		if p.Is == "session" && p.By != "" {
			is = t.BySession(p.By)
		}
		out := say(name + t.Between + is)
		if p.Job != "" {
			out = append(out, t.Aloud.OnScreen)
		}
		return out
	case "app":
		switch p.Is {
		case "unlinked":
			return say(t.NotLinked(app))
		case "none":
			return say(t.NoneIn(app))
		case "all":
			return say(t.EveryIn(app))
		}
		return say(t.SomeIn(app, p.Total), names(3))
	case "person":
		return say(name, strings.ReplaceAll(p.By, " · ", t.Between), p.Text)
	case "day":
		switch {
		case p.Total > 0:
			return append(say(t.Day[p.Day](p.Total)), titles(p.Rows, 3)...)
		case p.Why == "early":
			return say(t.Early)
		case p.Name != "":
			return say(t.NoneDay(p.Name))
		}
		return say(t.Empty[p.Day])
	case "due":
		if p.Total == 0 {
			return say(t.NoneDue(p.Name))
		}
		return append(say(t.Due(p.Total)), titles(p.Rows, 3)...)
	case "matter":
		switch {
		case p.Text != "":
			return say(p.Text)
		case p.Why == "weak":
			return say(t.Missing["matter"](p.Name, ""))
		}
		return say(m.T.Memory.NoAnswer)
	case "help":
		return say(p.Text)
	case "which":
		return say(t.WhichOne)
	case "missing":
		if len(p.Silent) > 0 {
			return say(t.Unsure(p.Name), t.Silent(m.appNames(p.Silent)))
		}
		if fn := t.Missing[p.Act]; fn != nil {
			return say(fn(p.Name, app))
		}
	case "work":
		return say(t.Job[p.Is], p.Text)
	case "unclear":
		return say(t.Unclear)
	}
	return say(t.Newer)
}

func titles(rows []desk.Row, most int) (out []string) {
	for _, r := range rows[:min(len(rows), most)] {
		out = append(out, r.Title)
	}
	return out
}

// sureOf is the question of a card that waits for a yes.
func (m *Model) sureOf(p desk.Outcome) words.Question {
	if p.Aloud && p.Act == string(desk.Resume) {
		return m.T.Assist.Aloud.Resume
	}
	return m.T.Ask[desk.Verb(p.Act)]
}

// aloudButton is the microphone beside the field.
func (m *Model) aloudButton(shut func() bool) {
	if m.Ear == nil {
		return
	}
	ui.DynamicOn(func() bool { return m.aloud.at.Get() != "" }, func(on bool) {
		icon, label, face := icons.Mic, m.T.Assist.Aloud.Start, s.Of(s.TextColor(accent), s.Background(accentTint))
		if on {
			icon, label, face = icons.Square, m.T.Assist.Aloud.End, s.Of(s.TextColor(red), s.Background(redTint))
		}
		ui.Button("").Label(label).OnClick(m.talkAloud).Disabled(shut).
			Style(s.Width(38), s.Height(38), s.Padding(0), s.Radius(19), s.BorderWidth(0), s.NoShrink(true), s.Align(s.Center), s.Justify(s.Center), face).
			Children(func() { ui.Icon(icon).Style(s.Width(18), s.Height(18)) })
	})
}

// aloudBar says above the field what the microphone is doing, and why not.
func (m *Model) aloudBar() {
	if m.Ear == nil {
		return
	}
	a, t := &m.aloud, m.T.Assist.Aloud
	ask := func(title, sub, yes string, do func()) {
		ui.Column().Style(card, s.Padding(14, 16), s.Gap(8)).Children(func() {
			ui.Text(title).Style(strong)
			ui.Text(sub).Style(normal, s.TextColor(s.Palette.TextMuted))
			ui.Row().Style(s.Gap(8)).Children(func() {
				button(yes, nil, primary, do)
				button(m.T.Cancel, nil, plain, func() { m.quietAloud("", false) })
			})
		})
	}
	line := func(look tone, icon *ui.SVG, text string, more func()) {
		ui.Row().Style(s.Padding(8, 8, 8, 12), s.Gap(8), s.Radius(12), s.Align(s.Center), s.MinHeight(46), s.Background(look.tint)).Children(func() {
			if icon == nil {
				ui.Spinner().Style(s.Width(16), s.Height(16), s.NoShrink(true))
			} else {
				ui.Icon(icon).Style(s.Width(16), s.Height(16), s.TextColor(look.ink), s.NoShrink(true))
			}
			ui.Text(text).Style(small, s.TextColor(s.Palette.Text), s.Grow(1), s.MinWidth(0))
			if more != nil {
				more()
			}
		})
	}
	type seen struct {
		at, why     string
		some, waits bool
	}
	ui.DynamicOn(func() seen {
		at := a.at.Get()
		return seen{at, a.why.Get(), at == aloudHears && m.saying.Get() != "", at == aloudHears && len(a.unread.Get()) > 0}
	}, func(x seen) {
		switch x.at {
		case "":
			if x.why == "" {
				return
			}
			line(toneWait, icons.CircleAlert, t.Over[x.why], func() {
				if x.why == "denied" || x.why == "speech" {
					button(t.Settings, nil, bare, m.Ear.Settings)
				}
				iconButton(icons.X, m.T.Assist.Aloud.Close, func() { a.why.Set("") })
			})
		case aloudAsk:
			ask(t.AppleTitle, t.AppleSub, t.AppleYes, func() {
				a.apple.Set(true)
				m.keepAloud()
				m.listen()
			})
		case aloudFetch:
			ask(t.FetchTitle, t.FetchSub, t.FetchYes, m.fetchAloud)
		case aloudOpening:
			line(toneQuiet, nil, t.Opening, nil)
		case aloudFetching:
			line(toneQuiet, nil, t.Fetching, nil)
		case aloudNods:
			line(toneAccent, icons.Volume, t.Waiting, nil)
		case aloudReads:
			line(toneAccent, icons.Volume, t.Reading, nil)
		case aloudFixes:
			line(toneQuiet, icons.PencilLine, t.Fixing, nil)
		default:
			switch {
			case x.some:
				line(toneAccent, icons.Mic, t.Pausing, func() { button(t.Change, nil, bare, m.fixAloud) })
			case x.waits:
				line(toneAccent, icons.Mic, t.Waiting, nil)
			default:
				line(toneAccent, icons.Mic, t.Hearing, nil)
			}
		}
	})
}

// aloudSection are the settings of it.
func (m *Model) aloudSection() {
	if m.Ear == nil {
		return
	}
	a, t, lang := &m.aloud, m.T.Assist.Aloud, m.T.Locale
	go func() {
		how, err := m.Ear.Look(context.Background(), lang)
		m.post(func() {
			if err == nil && m.T.Locale == lang {
				a.how.Set(how)
			}
		})
	}()
	section(t.Section, func() {
		ui.DynamicOnFunc(a.how.Get, func(how Hearing) {
			ids := []string{""}
			for _, x := range how.Voices {
				ids = append(ids, x.ID)
			}
			if !slices.Contains(ids, a.voice.Peek()) {
				ids = append(ids, a.voice.Peek()) // of another language: it stays chosen there
			}
			ui.Column().Style(s.Padding(12, 16), s.Gap(8)).Children(func() {
				ui.Text(t.Voice).Style(strong)
				ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					ui.SelectNamed(a.voice, ids, func(id string) string {
						x := find(how.Voices, func(x Speaker) bool { return x.ID == id })
						if x.ID == "" {
							return t.Best
						}
						return dotted(x.Name, t.Quality[x.Quality])
					}).Label(t.Voice).Style(s.Grow(1), s.MinWidth(0)).OnChange(m.keepAloud)
					button(t.Try, icons.Volume, plain, func() { m.Ear.Stop(m.speech(t.Sample)) }).Disabled(func() bool { return a.at.Get() != "" })
				})
				ui.Text(t.VoiceSub).Style(small)
			})
			if how.How == "" {
				return
			}
			line()
			setting(t.How, t.HowIs[how.How], func() {
				if how.How == "apple" {
					m.toggle(t.How, a.apple.Get, func(on bool) { a.apple.Set(on); m.keepAloud() })
				}
			})
		}, nil)
	})
}
