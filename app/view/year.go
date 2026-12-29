package view

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"slices"
	"time"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
	"github.com/leeguooooo/shikigami/app/words"
)

// The review of a year: one number a page, on a colour of its own in light
// and dark alike. Pages with nothing to count are left out.

var white = s.RGB(255, 255, 255)

func veil(a float32) s.Color { return s.RGBA(255, 255, 255, a) }

const night = "#1b2559"

// lookBack leads to it from a daily report.
func (m *Model) lookBack(x dayView) {
	t := m.T.Year
	ui.ButtonBase().Label(t.Title(x.Year)).OnClick(func() { m.yearOn.Set(x.Year) }).
		Style(s.Padding(14, 18), s.Gap(14), s.Radius(14), s.Background(s.Hex(night)), s.Align(s.Center), s.Justify(s.Start), s.NoShrink(true), s.Overflow(s.Clip), s.Hover(s.Opacity(.94))).
		Draw(func(p *ui.Painter, r ui.Rect) {
			p.Clip(r, 14, func() {
				disc(p, r.X+r.W*.86, r.Y+r.H*.2, r.H*1.3, veil(.05))
				disc(p, r.X+r.W*.92, r.Y+r.H*.5, r.H*.8, veil(.06))
			})
		}).Children(func() {
		ui.Image(icons.Fox).Style(s.Width(44), s.Height(44), s.NoShrink(true))
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.AlignSelf(s.Center)).Children(func() {
			ui.Text(t.Title(x.Year)).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(white))
			ui.Text(t.Lead).Style(small, s.TextColor(veil(.72)))
		})
		ui.Icon(icons.ChevronRight).Style(s.Width(16), s.Height(16), s.NoShrink(true), s.TextColor(veil(.8)))
	})
}

// review reads a year and shows it.
func (m *Model) review(year int) {
	got := ui.NewSignalFunc[*desk.Year](nil, func(a, b *desk.Year) bool { return a == b })
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	svc := m.svc
	go func() {
		y, err := svc.Year(ctx, year)
		m.post(func() {
			switch {
			case ctx.Err() != nil:
			case err != nil:
				m.yearOn.Set(0)
				m.say(ui.Toast{Title: m.T.Year.Failed})
			default:
				got.Set(&y)
			}
		})
	}()
	if !onPhone {
		ui.Box().Style(s.Height(barHeight), s.NoShrink(true)).DragWindow()
	}
	side := s.Padding(0, 24, 28, 24)
	if onPhone {
		side = s.Padding(8, 12, 12, 12)
	}
	ui.Column().Style(s.Grow(1), s.MinHeight(0), s.Align(s.Center), s.Justify(s.Center), side).Children(func() {
		ui.DynamicOn(got.Get, func(y *desk.Year) {
			if y == nil {
				ui.Row().Label(m.T.Loading).Style(s.Grow(1), s.Align(s.Center)).Children(func() { ui.Spinner().Style(s.Width(20), s.Height(20)) })
				return
			}
			m.show(y)
		})
	})
}

// slide is a page: art behind it, top fills what the words below leave free.
type slide struct {
	ground string
	art    func(p *ui.Painter, r ui.Rect)
	top    func(k *ui.Animated)
	words  func(k *ui.Animated)
}

func (m *Model) show(y *desk.Year) {
	t := m.T.Year
	at, shooting := ui.NewSignal(0), ui.NewSignal(false)
	window := ui.Current().Size()
	high := window.Peek().Height
	all := m.slides(y, high, shooting)
	last := len(all) - 1
	turn := func(n int) func() {
		return func() { at.Set(min(max(at.Peek()+n, 0), last)) }
	}
	ui.Shortcut(0, ui.KeyRight, turn(1))
	ui.Shortcut(0, ui.KeyLeft, turn(-1))
	ui.Shortcut(0, ui.KeyEscape, func() { m.yearOn.Set(0) })
	ui.DynamicOn(at.Get, func(i int) {
		x := all[i]
		k := ui.NewAnimated(0, ui.Animation{Duration: 1100 * time.Millisecond, Ease: ui.EaseOut})
		k.Set(1)
		round := func() s.Attr {
			if shooting.Get() { // a picture has no corners of the window in it
				return s.Radius(0)
			}
			return s.Radius(18)
		}
		card := ui.Column().Style(s.Width(s.Fill), s.MaxWidth(760), s.Grow(1), s.MinHeight(0), s.MaxHeight(680), s.Background(s.Hex(x.ground)), s.Overflow(s.Clip), s.Padding(20, 40, 30, 40), s.When(onPhone, s.Padding(16, 24, 20, 24)), s.Dynamic(round))
		if x.art != nil {
			card.Draw(func(p *ui.Painter, r ui.Rect) {
				edge := float32(18)
				if shooting.Get() {
					edge = 0
				}
				p.Clip(r, edge, func() { x.art(p, r) })
			})
		}
		if i < last {
			card.OnClick(turn(1))
		}
		plain := func() bool { return !shooting.Get() }
		card.Children(func() {
			ui.Row().Style(s.Gap(5), s.Height(28), s.Align(s.Center), s.NoShrink(true)).Children(func() {
				ui.Show(plain, func() {
					for n := range all {
						bar := ui.Box().Style(s.Grow(1), s.Basis(0), s.Height(3), s.Radius(2), s.Background(veil(.28)))
						if n <= i {
							bar.Style(s.Background(white))
						}
					}
					pale(iconButton(icons.X, t.Close, func() { m.yearOn.Set(0) })).Style(s.Margin(0, -8, 0, 8))
				})
			})
			ui.Column().Style(s.Grow(1), s.Basis(0), s.MinHeight(0), s.Justify(s.Center)).Children(func() {
				if x.top != nil {
					x.top(k)
				}
			})
			ui.Column().Style(s.NoShrink(true)).Children(func() { x.words(k) })
			ui.Show(plain, func() {
				ui.Row().Style(s.Gap(8), s.Margin(14, -6, 0, 0), s.Align(s.Center), s.NoShrink(true)).Children(func() {
					if i == last {
						if m.Picture != nil {
							solid(t.Save, func() { m.shoot(y.Year, shooting, card, window) })
						}
						soft(t.Again, func() { at.Set(0) })
					}
					ui.Spacer()
					if i > 0 {
						pale(iconButton(icons.ChevronLeft, t.Back, turn(-1)))
					}
					if i < last {
						pale(iconButton(icons.ChevronRight, t.Next, turn(1)))
					}
				})
			})
		})
	})
}

func pale(e ui.Element) ui.Element {
	return e.Style(s.Width(34), s.Height(34), s.Radius(17), s.TextColor(white), s.Background(veil(.12)), s.Hover(s.TextColor(white), s.Background(veil(.22))))
}

func pillButton(label string, ground, ink s.Color, do func()) {
	ui.ButtonBase().Label(label).OnClick(do).Style(s.Height(38), s.Padding(0, 18), s.Radius(19), s.Background(ground), s.Align(s.Center), s.Justify(s.Center), s.NoShrink(true), s.Hover(s.Opacity(.9))).Children(func() {
		ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(ink), s.NoWrap(true))
	})
}
func solid(label string, do func()) { pillButton(label, white, s.Hex(night), do) }
func soft(label string, do func())  { pillButton(label, veil(.16), white, do) }

// What a page says: a line above, the number, a sentence, and how it was counted.
func above(text string) {
	ui.Text(text).Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(veil(.8)))
}
func sentence(text string) {
	ui.Text(text).Style(s.FontSize(28), s.When(onPhone, s.FontSize(23)), s.FontWeight(s.Semibold), s.LineHeight(1.35), s.TextColor(white))
}
func counted[V ui.StringValue](text V) {
	ui.Text(text).Style(s.FontSize(13), s.LineHeight(1.6), s.Margin(12, 0, 0, 0), s.TextColor(veil(.68)))
}

// roll is a number that runs up to n, smaller in a low window.
func roll(k *ui.Animated, high float32, n int, say func(int) string) ui.Element {
	size := min(max(high*.17, 84), 148)
	if onPhone {
		size = 96
	}
	if wide := len(say(n)); wide > 5 {
		size *= 5 / float32(wide)
	}
	return ui.Text(func() string { return say(int(math.Round(float64(n) * float64(k.Get())))) }).Label(say(n)).
		Style(s.FontSize(size), s.FontWeight(s.Bold), s.LineHeight(1.08), s.LetterSpacing(-size*.035), s.TextColor(white), s.NoWrap(true))
}

// grown is how far the page has come up. What is drawn with it goes on until
// it is there.
func grown(p *ui.Painter, k *ui.Animated) float32 {
	at := k.Get()
	if at < 1 {
		p.AnimationFrame()
	}
	return at
}

func disc(p *ui.Painter, x, y, r float32, c s.Color) {
	p.Fill(ui.Rect{X: x - r, Y: y - r, W: 2 * r, H: 2 * r}, c, r)
}

// sinceDawn is how far a time is into its day, which begins at four.
func sinceDawn(at time.Time) int { return ((at.Hour()+20)%24)*60 + at.Minute() }
func atDawn(minutes int) string {
	n := (minutes + 4*60) % (24 * 60)
	return fmt.Sprintf("%02d:%02d", n/60, n%60)
}

func (m *Model) slides(y *desk.Year, high float32, shooting *ui.Signal[bool]) (out []slide) {
	t, tag := m.T.Year, m.T.Locale
	rolling := func(k *ui.Animated, n int, say func(int) string) { roll(k, high, n, say) }
	number := func(n int) string { return words.Number(tag, n) }
	add := func(there bool, x slide) {
		if there {
			out = append(out, x)
		}
	}
	add(true, slide{ground: night, art: func(p *ui.Painter, r ui.Rect) {
		disc(p, r.X+r.W*.74, r.Y+r.H*.27, r.W*.44, veil(.05))
		disc(p, r.X+r.W*.74, r.Y+r.H*.27, r.W*.30, veil(.07))
	}, top: func(*ui.Animated) {
		size := min(230, high*.32)
		if onPhone {
			size = 170
		}
		ui.Image(icons.Fox).Style(s.Width(size), s.Height(size), s.AlignSelf(s.End), s.Margin(0, 40, 0, 0), s.When(onPhone, s.Margin(0)))
	}, words: func(*ui.Animated) {
		above(t.Name)
		ui.Text(t.Cover(y.Year)).Style(s.FontSize(50), s.When(onPhone, s.FontSize(36)), s.FontWeight(s.Bold), s.LineHeight(1.2), s.TextColor(white))
		counted(t.Counted(words.DateOf(tag, dateOf(y.From)), words.DateOf(tag, dateOf(y.To))))
	}})
	add(y.Matters > 0, slide{ground: "#3157d5", top: func(k *ui.Animated) { dots(k, y.Matters) }, words: func(k *ui.Animated) {
		above(t.Matters)
		rolling(k, y.Matters, number)
		if y.People > 0 {
			sentence(t.With(y.People))
		} else {
			sentence(t.Things)
		}
		counted(t.Once)
	}})
	if len(y.Top) > 0 {
		who := y.Top[0]
		add(true, slide{ground: "#0f6b5c", art: func(p *ui.Painter, r ui.Rect) { disc(p, r.X+r.W*.9, r.Y+r.H*.08, r.W*.36, veil(.06)) },
			top: func(k *ui.Animated) { m.bars(k, y.Top, true, high) }, words: func(*ui.Animated) {
				above(t.Partner)
				sentence(t.Together(who.Name, who.N))
				counted(t.Each)
			}})
	}
	if y.Busiest.N > 0 {
		day := dateOf(y.Busiest.Day)
		add(true, slide{ground: "#8a4a12", top: func(*ui.Animated) { m.monthOf(day, y) }, words: func(k *ui.Animated) {
			above(t.Busiest)
			rolling(k, day.Day(), func(n int) string { return t.Date(int(day.Month()), n) })
			sentence(t.ThatDay(y.Busiest.N))
			counted(t.ByReport)
		}})
	}
	if !y.Latest.IsZero() {
		local := y.Latest.Local()
		add(true, slide{ground: "#2a1f52", art: moon, words: func(k *ui.Animated) {
			above(t.Latest)
			rolling(k, sinceDawn(local), atDawn)
			sentence(t.Late(words.DateOf(tag, local.Add(-4*time.Hour))))
			counted(t.Dawn)
		}})
	}
	add(y.Sent > 0, slide{ground: "#8d3158", top: chatter, words: func(k *ui.Animated) {
		above(t.Saved)
		rolling(k, y.Sent, number)
		if y.Answered > 0 {
			sentence(t.Asked(y.Answered))
		} else {
			sentence(t.Wrote)
		}
		counted(t.WroteHow)
	}})
	if x := y.Sessions; x != nil && x.Count > 0 {
		add(true, slide{ground: "#1f5673", top: func(k *ui.Animated) { m.months(k, x.Months) }, words: func(k *ui.Animated) {
			above(t.Sessions)
			rolling(k, x.Count, number)
			sentence(t.LastAt(words.Clock(x.Latest)))
			counted(t.SessionsHow(words.DateOf(tag, dateOf(x.From))))
		}})
		add(len(x.Top) > 0, slide{ground: "#4b3a8f", art: func(p *ui.Painter, r ui.Rect) { disc(p, r.X+r.W*.1, r.Y+r.H*.05, r.W*.4, veil(.05)) },
			top: func(k *ui.Animated) { m.bars(k, x.Top, false, high) }, words: func(k *ui.Animated) {
				above(t.Projects)
				rolling(k, x.Projects, number)
				sentence(t.Most(x.Top[0].Name))
				counted(t.ProjectsHow)
			}})
	}
	out = append(out, slide{ground: night, art: func(p *ui.Painter, r ui.Rect) {
		disc(p, r.X+r.W*.85, r.Y+r.H*.1, r.W*.34, veil(.05))
	}, top: func(*ui.Animated) {
		size, big := float32(128), float32(72)
		if onPhone || high < 700 {
			size, big = 84, 52
		}
		ui.Row().Style(s.Gap(22), s.When(onPhone, s.Gap(16)), s.Align(s.Center)).Children(func() {
			ui.Image(icons.Fox).Style(s.Width(size), s.Height(size), s.NoShrink(true))
			ui.Column().Children(func() {
				above(t.Mine)
				ui.Text(fmt.Sprint(y.Year)).Style(s.FontSize(big), s.FontWeight(s.Bold), s.LineHeight(1.1), s.LetterSpacing(-1.5), s.TextColor(white))
			})
		})
	}, words: func(*ui.Animated) { m.sum(y, shooting) }})
	return out
}

// sum has no name of anybody in it: it is what gets shared.
func (m *Model) sum(y *desk.Year, shooting *ui.Signal[bool]) {
	t, tag := m.T.Year, m.T.Locale
	type tile struct{ n, what string }
	var all []tile
	add := func(there bool, n, what string) {
		if there {
			all = append(all, tile{n, what})
		}
	}
	add(y.Matters > 0, words.Number(tag, y.Matters), t.Things)
	add(y.People > 0, words.Number(tag, y.People), t.People)
	add(y.Sent > 0, words.Number(tag, y.Sent), t.Messages)
	if y.Sessions != nil {
		add(y.Sessions.Count > 0, words.Number(tag, y.Sessions.Count), t.InSessions)
	}
	if y.Busiest.N > 0 {
		day := dateOf(y.Busiest.Day)
		add(true, t.Date(int(day.Month()), day.Day()), t.Busiest)
	}
	add(!y.Latest.IsZero(), words.Clock(y.Latest), t.Latest)
	wide := 3
	if onPhone {
		wide = 2
	}
	ui.Column().Style(s.Gap(12)).Children(func() {
		for some := range slices.Chunk(all, wide) {
			ui.Row().Style(s.Gap(12), s.Align(s.Stretch)).Children(func() {
				for _, x := range some {
					ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Padding(16, 18), s.Radius(16), s.Background(veil(.12))).Children(func() {
						ui.Text(x.n).Style(s.FontSize(38), s.When(onPhone, s.FontSize(30)), s.FontWeight(s.Bold), s.LineHeight(1.2), s.LetterSpacing(-.8), s.TextColor(white), s.NoWrap(true))
						ui.Text(x.what).Style(s.FontSize(13), s.TextColor(veil(.76)))
					})
				}
				for range wide - len(some) {
					ui.Box().Style(s.Grow(1), s.Basis(0))
				}
			})
		}
	})
	since := ""
	if y.Sessions != nil {
		since = words.DateOf(tag, dateOf(y.Sessions.From))
	}
	// On the picture stands what the numbers cover.
	counted(func() string {
		if shooting.Get() {
			return t.Covers(words.DateOf(tag, dateOf(y.From)), words.DateOf(tag, dateOf(y.To)), since)
		}
		return t.NoNames
	})
}

// dots has one for every matter.
func dots(k *ui.Animated, n int) {
	ui.Box().Style(s.Width(s.Fill), s.Grow(1), s.Margin(14, 0, 18, 0)).Draw(func(p *ui.Painter, r ui.Rect) {
		pitch := float32(34)
		for pitch > 7 && int(r.W/pitch)*int(r.H/pitch) < n {
			pitch--
		}
		cols, rows := int(r.W/pitch), int(r.H/pitch)
		lit := int(math.Round(float64(n) * float64(grown(p, k))))
		for i := range cols * rows {
			a := float32(.13)
			if i < lit {
				a = .8
			}
			disc(p, r.X+pitch*(float32(i%cols)+.5), r.Y+pitch*(float32(i/cols)+.5), pitch*.29, veil(a))
		}
	})
}

// bars are the first three of something, the longest as wide as there is room.
func (m *Model) bars(k *ui.Animated, all []desk.Tally, faces bool, high float32) {
	most := float32(max(all[0].N, 1))
	gap, thick := float32(18), float32(14)
	if high < 700 && !onPhone {
		gap, thick = 9, 9
		if high < 600 && !faces {
			all = all[:min(len(all), 2)]
		}
	}
	ui.Column().Style(s.Gap(gap)).Children(func() {
		for _, x := range all {
			ui.Row().Style(s.Gap(14), s.Align(s.Center)).Children(func() {
				if faces {
					first := "?"
					for _, r := range x.Name {
						first = string(r)
						break
					}
					ui.Row().Style(s.Width(52), s.Height(52), s.Radius(26), s.Background(veil(.2)), s.Align(s.Center), s.Justify(s.Center), s.NoShrink(true)).Children(func() {
						ui.Text(first).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(white))
					})
				}
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(gap/2.5)).Children(func() {
					ui.Row().Style(s.Justify(s.SpaceBetween), s.Gap(10), s.Align(s.Baseline)).Children(func() {
						ui.Text(x.Name).Style(s.FontSize(17), s.FontWeight(s.Medium), s.TextColor(white), oneLine)
						ui.Text(words.Number(m.T.Locale, x.N)).Style(s.FontSize(17), s.FontWeight(s.Bold), s.TextColor(white), s.NoShrink(true), digits)
					})
					ui.Box().Style(s.Width(s.Fill), s.Height(thick)).Draw(func(p *ui.Painter, r ui.Rect) {
						p.Fill(r, veil(.14), thick/2)
						r.W = max(r.W*float32(x.N)/most*grown(p, k), thick)
						p.Fill(r, veil(.92), thick/2)
					})
				})
			})
		}
	})
}

// monthOf is the month of the busiest day, brighter with more matters.
func (m *Model) monthOf(day time.Time, y *desk.Year) {
	first := time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.Local)
	start := first.AddDate(0, 0, -(int(first.Weekday()-m.T.Daily.First)+7)%7)
	ui.Column().Style(s.Gap(5), s.Width(s.Fill), s.Grow(1), s.MinHeight(0), s.Justify(s.Center), s.Margin(8, 0, 14, 0)).Children(func() {
		for d := start; d.Before(first.AddDate(0, 1, 0)); d = d.AddDate(0, 0, 7) {
			ui.Row().Style(s.Gap(6), s.Grow(1), s.Basis(0), s.MinHeight(0), s.MaxHeight(40), s.Align(s.Stretch)).Children(func() {
				for i := range 7 {
					at := d.AddDate(0, 0, i)
					cell := ui.Row().Style(s.Grow(1), s.Basis(0), s.MinHeight(0), s.Radius(8), s.Align(s.Center), s.Justify(s.Center))
					if at.Month() != day.Month() {
						continue
					}
					n := y.Days[at.Format(time.DateOnly)]
					ground, ink := veil(.08), veil(.5)
					switch {
					case at.Equal(day):
						ground, ink = white, s.Hex("#8a4a12")
					case n > 0:
						ground, ink = veil(.16+.44*float32(n)/float32(y.Busiest.N)), white
					}
					cell.Style(s.Background(ground)).Children(func() {
						ui.Text(itoa(at.Day())).Style(s.FontSize(13), s.LineHeight(1), s.FontWeight(s.Medium), s.TextColor(ink), digits)
					})
				}
			})
		}
	})
}

// months are twelve bars, by when sessions were used last.
func (m *Model) months(k *ui.Animated, all []int) {
	if len(all) != 12 {
		return
	}
	most := float32(max(slices.Max(all), 1))
	ui.Row().Style(s.Grow(1), s.Gap(8), s.Align(s.Stretch), s.Margin(14, 0, 20, 0)).Children(func() {
		for i, n := range all {
			ui.Column().Style(s.Grow(1), s.Basis(0), s.MinWidth(0), s.Gap(6)).Children(func() {
				ui.Box().Style(s.Width(s.Fill), s.Grow(1)).Draw(func(p *ui.Painter, r ui.Rect) {
					h, a := max(r.H*float32(n)/most*grown(p, k), 4), float32(.9)
					if n == 0 {
						a = .2
					}
					p.Fill(ui.Rect{X: r.X, Y: r.Y + r.H - h, W: r.W, H: h}, veil(a), min(6, h/2))
				})
				ui.Text(itoa(i+1)).Style(s.FontSize(11), s.TextAlign(s.Center), s.TextColor(veil(.7)), digits)
			})
		}
	})
}

func moon(p *ui.Painter, r ui.Rect) {
	size := min(r.W, r.H) * .19
	x, y := r.X+r.W*.74, r.Y+r.H*.27
	disc(p, x, y, size, veil(.94))
	disc(p, x-size*.42, y-size*.22, size*.86, s.Hex("#2a1f52"))
	for i, at := range [][2]float32{{.10, .16}, {.22, .31}, {.34, .13}, {.45, .36}, {.52, .19}, {.92, .47}, {.93, .13}, {.36, .24}} {
		disc(p, r.X+r.W*at[0], r.Y+r.H*at[1], 1.8+float32(i%3), veil(.45+.15*float32(i%3)))
	}
}

// chatter is much said by one side, and one short word by the other.
func chatter(k *ui.Animated) {
	ui.Box().Style(s.Width(s.Fill), s.Grow(1), s.Margin(14, 0, 18, 0)).Draw(func(p *ui.Painter, r ui.Rect) {
		step := r.H / 5
		h := min(step*.8, 46)
		for i, w := range []float32{.56, .74, .44, .64} {
			wide := max(r.W*w*min(1, grown(p, k)*(1.6-.2*float32(i))), h)
			p.Fill(ui.Rect{X: r.X + r.W - wide, Y: r.Y + float32(i)*step, W: wide, H: h}, veil(.18+.05*float32(i)), h/2)
		}
		p.Fill(ui.Rect{X: r.X, Y: r.Y + 4*step, W: r.W * .2, H: h}, veil(.88), h/2)
	})
}

// shoot saves the page that shows as a picture, without its buttons.
func (m *Model) shoot(year int, shooting *ui.Signal[bool], card ui.Element, window ui.Reader[ui.Size]) {
	t := m.T.Year
	shooting.Set(true)
	take := m.Picture
	go func() {
		time.Sleep(200 * time.Millisecond) // until it shows that way
		shot, err := take()
		m.post(func() {
			box, whole := card.Bounds(), window.Peek()
			shooting.Set(false)
			go func() {
				var path string
				if err == nil {
					path, err = cut(shot, box, whole.Width, fmt.Sprintf("shikigami-%d.png", year))
				}
				saved := ""
				if err == nil && onPhone {
					err = mygo.Share(mygo.ShareOptions{Files: []string{path}})
				} else if err == nil {
					saved, err = mygo.Dialog.SaveCopy(path, filepath.Base(path))
				}
				m.post(func() {
					switch {
					case err != nil:
						m.say(ui.Toast{Title: t.NotSaved})
					case saved != "":
						m.say(ui.Toast{Title: t.Stored})
					}
				})
			}()
		})
	}()
}

// cut writes the part of a window's picture that box is, and says where.
func cut(shot []byte, box ui.Rect, wide float32, name string) (string, error) {
	img, err := png.Decode(bytes.NewReader(shot))
	if err != nil {
		return "", err
	}
	k := float32(img.Bounds().Dx()) / max(wide, 1)
	from := image.Rect(int(math.Ceil(float64(box.X*k))), int(math.Ceil(float64(box.Y*k))), int((box.X+box.W)*k), int((box.Y+box.H)*k)).Intersect(img.Bounds())
	if from.Empty() {
		return "", fmt.Errorf("nothing at %v", box)
	}
	out := image.NewRGBA(image.Rect(0, 0, from.Dx(), from.Dy()))
	draw.Draw(out, out.Bounds(), img, from.Min, draw.Src)
	var b bytes.Buffer
	if err := png.Encode(&b, out); err != nil {
		return "", err
	}
	path := filepath.Join(os.TempDir(), name)
	return path, os.WriteFile(path, b.Bytes(), 0o600)
}
