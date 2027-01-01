package view

import (
	"context"
	"log"
	"time"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/skip2/go-qrcode"

	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/pair"
	"github.com/leeguooooo/shikigami/app/words"
)

// Phones is the Mac's list of phones; see pair.Host.
type Phones interface {
	Status() pair.Status
	OpenLink(context.Context) error
	CloseLink()
	Answer(key string, yes bool) error
	// Admit is a yes to a new Mac that may do everything, and Let changes that
	// for a paired one. NotNow leaves one that asks as it is.
	Admit(key string) error
	Let(key string, all bool) error
	NotNow(key string)
	Remove(key string) error
	Rename(name string) error
	// Seal is the user's word on a phone that wants to agree for them, by the code
	// that both show, and Unseal takes it back.
	Seal(code string, yes bool) error
	Unseal(key string) error
}

// Linked shows the list of phones anew. It may be called on any goroutine.
func (m *Model) Linked() {
	m.post(func() {
		x := m.Phones.Status()
		m.phones.Set(x)
		m.linking.Set(x.Link != "" || x.Asking != nil)
		var ask sealAsk
		if q := x.Sealing; q != nil {
			ask = sealAsk{q.Key, q.Name, q.Code}
		}
		m.sealAsk.Set(ask)
		for _, p := range x.Phones {
			if p.Key == x.Wants && m.letting.Peek().Key == "" {
				m.letting.Set(p)
			}
		}
		m.offerBack()
	})
}

func (m *Model) link() {
	m.opening.Set(true)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		err := m.Phones.OpenLink(ctx)
		m.post(func() {
			m.opening.Set(false)
			if err != nil {
				log.Println("phones:", err)
				m.say(ui.Toast{Title: m.T.PhoneTrouble, Type: "error"})
			}
		})
	}()
}

// pairing is the code for a new phone, and then the question about it.
func (m *Model) pairing() {
	if m.Phones == nil {
		return
	}
	t := m.T
	scan, copied, title := t.ScanSub, t.LinkCopied, t.ConnectPhone
	if m.Macs != nil {
		scan, copied, title = t.Macs.ScanSub, t.Macs.Copied, t.Macs.Let
	}
	type shown struct {
		link, key, name, code string
		mac, get              bool
	}
	get := ui.NewSignal(false) // the app itself first
	now := func() shown {
		x := m.phones.Get()
		if a := x.Asking; a != nil {
			return shown{key: a.Key, name: a.Name, code: a.Code, mac: a.Mac}
		}
		return shown{link: x.Link, get: get.Get()}
	}
	ui.Dialog(m.linking, func(panel ui.Element) {
		panel.Label(title).Style(s.Width(400), s.Padding(24), s.Radius(14))
		ui.DynamicOn(now, func(x shown) {
			ui.Column().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				if x.get {
					ui.Text(t.NoAppTitle).Style(heading)
					code(words.TestFlight, 264)
					ui.Text(t.NoAppSub).Style(small, s.TextAlign(s.Center))
					ui.Row().Style(s.Gap(8), s.Margin(12, 0, 0, 0)).Children(func() {
						button(t.CopyLink, icons.Copy, plain, func() {
							mygo.Clipboard.WriteText(words.TestFlight)
							m.say(ui.Toast{Title: t.Copied})
						})
						button(t.HaveApp, nil, primary, func() { get.Set(false) }).Focus()
					})
					return
				}
				if x.key == "" {
					ui.Text(t.ScanTitle).Style(heading)
					code(x.link, 264)
					ui.Text(scan).Style(small, s.TextAlign(s.Center))
					ui.Row().Style(s.Gap(8), s.Margin(12, 0, 0, 0)).Children(func() {
						button(t.CopyLink, icons.Copy, plain, func() {
							mygo.Clipboard.WriteText(x.link)
							m.say(ui.Toast{Title: copied})
						})
						button(t.Cancel, nil, plain, func() { m.linking.Set(false) }).Focus()
					})
					if words.TestFlight != "" {
						button(t.NoApp, nil, bare, func() { get.Set(true) })
					}
					return
				}
				ui.Text(t.AsksToPair(x.name)).Style(heading, s.TextAlign(s.Center))
				number(x.code)
				same := t.SameCode
				if x.mac && m.Macs != nil {
					same = t.Macs.Same
				}
				ui.Text(same).Style(normal, s.TextAlign(s.Center), s.TextColor(s.Palette.TextMuted))
				answer := func(yes bool) func() {
					return func() {
						go func() {
							var err error
							if yes && x.mac && m.Macs != nil {
								err = m.Phones.Admit(x.key) // the text above says all of it
							} else {
								err = m.Phones.Answer(x.key, yes)
							}
							if err != nil {
								m.post(func() { m.fail(err) })
							}
						}()
					}
				}
				ui.Row().Style(s.Gap(8), s.Margin(12, 0, 0, 0)).Children(func() {
					button(t.TurnAway, nil, plain, answer(false)).Focus() // Return never lets one in
					button(t.Allow, nil, primary, answer(true))
				})
			})
		})
	})
	// Closed in any way, no phone can ask any more.
	ui.Watch(m.linking.Get, func(open, was bool) {
		if was && !open {
			get.Set(false)
			go m.Phones.CloseLink()
		}
	})
}

// number is a code to compare, in two halves.
func number(code string) {
	if len(code) == 6 {
		code = code[:3] + " " + code[3:]
	}
	ui.Text(code).Style(s.FontSize(40), s.FontWeight(s.Semibold), s.LineHeight(1.6), digits, s.NoWrap(true))
}

// code is a QR code, dark on light in every theme, as scanners want it.
func code(text string, size float32) {
	q, err := qrcode.New(text, qrcode.Low)
	if err != nil {
		return
	}
	dots := q.Bitmap()
	ui.Box().Label("QR").Style(s.Width(size), s.Height(size), s.Margin(8, 0), s.NoShrink(true)).Draw(func(p *ui.Painter, r ui.Rect) {
		p.Fill(r, s.RGB(255, 255, 255), 10)
		n := float32(len(dots))
		side := r.W / n
		for y, row := range dots {
			for x := 0; x < len(row); x++ {
				from := x
				for x < len(row) && row[x] {
					x++
				}
				if x > from {
					p.Fill(ui.Rect{X: r.X + float32(from)*side, Y: r.Y + float32(y)*side, W: float32(x-from) * side, H: side + 0.2}, s.RGB(0, 0, 0), 0)
				}
			}
		}
	})
}
