package view

import (
	"bytes"
	"image"
	"image/draw"
	_ "image/jpeg"
	_ "image/png"
	"slices"
	"strings"
	"sync"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// pictures is a service that has the pictures people chose for themselves.
type pictures interface {
	// Picture returns a file named in Net.Faces, nil when there is none.
	Picture(file string) []byte
}

var meTone = tone{s.LightDark(s.Hex("#ffffff"), s.Hex("#1b1c20")), s.LightDark(s.Hex("#1c1f26"), s.Hex("#eceef2"))}

var goneTone = tone{s.LightDark(s.Hex("#7b8088"), s.Hex("#9a9fa8")), s.LightDark(s.Hex("#e9ebee"), s.Hex("#33363d"))}

// gone tells whether somebody left the company: by the key of the account, or
// by their ID when work is all the user has with them.
func (m *Model) gone(key string) bool {
	if m.web().Gone[key] != "" {
		return true
	}
	k := m.owner(key)
	return k.Left != "" && k.ID == key && !k.In(desk.Life) && !k.In(desk.Fans)
}

// goneMark stands beside the name of who left.
func (m *Model) goneMark(key string) {
	ui.Show(func() bool { return m.gone(key) }, func() { pill(m.T.Net.Left, goneTone) })
}

// likewise is a picture, without its colors for who left.
func (m *Model) likewise(file string, gone bool) *ui.Bitmap {
	if gone && file != "" {
		file = "gray " + file
	}
	return m.bitmap(file)
}

// owner is the person behind the key of an account.
func (m *Model) owner(key string) desk.Known {
	if key == "" {
		return desk.Known{}
	}
	if i, ok := m.lookup().of[key]; ok {
		return m.web().People[i]
	}
	return desk.Known{}
}

// lookup finds people by ID and by the keys of their accounts. Every picture on
// a page asks for one of hundreds.
type lookup struct {
	net    *desk.Net
	by, of map[string]int
}

func (m *Model) lookup() *lookup {
	n := m.snap.Get().Net
	if m.known != nil && m.known.net == n {
		return m.known
	}
	x := &lookup{n, map[string]int{}, map[string]int{}}
	if n != nil {
		for i, k := range n.People {
			if _, ok := x.by[k.ID]; !ok {
				x.by[k.ID] = i
			}
			for _, key := range append([]string{k.ID}, keysOf(k)...) {
				if _, ok := x.of[key]; !ok && key != "" {
					x.of[key] = i
				}
			}
		}
	}
	m.known = x
	return x
}

func keysOf(k desk.Known) (out []string) {
	for _, x := range k.Sides {
		out = append(out, x.Key)
	}
	return out
}

// pictureOf is the file with somebody's picture. All their accounts share one,
// so that they look the same on every page.
func (m *Model) pictureOf(key string) string {
	faces := m.web().Faces
	if f := faces[key]; f != "" && key == "me" {
		return f
	}
	for _, h := range m.owner(key).Accounts {
		if f := faces[h.Key]; f != "" {
			return f
		}
	}
	return faces[key]
}

// bitmap is a picture, or nil until it is read: a page can have a hundred that
// were never shown. What asked for it is made again then.
func (m *Model) bitmap(file string) *ui.Bitmap {
	if file == "" {
		return nil
	}
	b, seen := m.bitmaps[file]
	if !seen {
		m.bitmaps[file] = nil
		m.toRead = append(m.toRead, file)
		if len(m.toRead) == 1 && !m.readingFaces {
			m.post(m.readFaces)
		}
	}
	if b == nil {
		m.newFaces.Get()
	}
	return b
}

// readFaces gets the pictures that were asked for, in the background.
func (m *Model) readFaces() {
	from, ok := m.svc.(pictures)
	files := m.toRead
	if m.toRead = nil; !ok || len(files) == 0 || m.readingFaces {
		m.toRead = files
		return
	}
	m.readingFaces = true
	go func() {
		// Some at a time, as those of another Mac come over the network, and each
		// lot shows as soon as it is there.
		for lot := range slices.Chunk(files, 12) {
			got := make([]*ui.Bitmap, len(lot))
			var all sync.WaitGroup
			for i, file := range lot {
				all.Go(func() { got[i] = picture(from, file) })
			}
			all.Wait()
			m.post(func() {
				for i, file := range lot {
					m.bitmaps[file] = got[i]
				}
				m.newFaces.Update(func(n int) int { return n + 1 })
			})
		}
		m.post(func() {
			if m.readingFaces = false; len(m.toRead) > 0 {
				m.readFaces()
			}
		})
	}()
}

func picture(from pictures, file string) *ui.Bitmap {
	name, gray := strings.CutPrefix(file, "gray ")
	data := from.Picture(name)
	if len(data) == 0 {
		return nil
	}
	if gray {
		if img, _, err := image.Decode(bytes.NewReader(data)); err == nil {
			pale := image.NewGray(img.Bounds())
			draw.Draw(pale, pale.Bounds(), img, img.Bounds().Min, draw.Src)
			return ui.NewBitmap(pale)
		}
	}
	b, _ := ui.DecodeBitmap(data)
	return b
}

// portrait is somebody's picture, or the first letter of the name on the
// color of the circle they are in. Who is known from work and from private
// life has both colors.
func (m *Model) portrait(key, name string, group bool, size float32) ui.Element {
	type shown struct {
		file       string
		work, life bool
		fans, gone bool
		loose      bool
		b          *ui.Bitmap
	}
	of := func() shown {
		k := m.owner(key)
		gone := m.gone(key)
		return shown{m.pictureOf(key), k.In(desk.Work) && k.ID != "", k.In(desk.Life) && k.ID != "", k.In(desk.Fans) && k.ID != "", gone, k.In(desk.Unsorted), m.likewise(m.pictureOf(key), gone)}
	}
	radius := size / 2
	if group {
		radius = size * 0.28
	}
	e := ui.Box().Style(s.Width(size), s.Height(size), s.Radius(radius), s.NoShrink(true), s.Overflow(s.Clip), s.Position(s.Relative))
	e.Children(func() {
		defer rim(size, radius)
		ui.DynamicOn(of, func(x shown) {
			if b := x.b; b != nil {
				ui.Image(b).Fit(ui.Cover).Style(s.Width(size), s.Height(size), s.Radius(radius))
				return
			}
			var t tone
			switch {
			case key == "me":
				t = meTone
			case x.gone:
				t = goneTone
			case x.work && x.life:
				t = tone{s.Palette.Text, s.Transparent}
			case x.work:
				t = circleInk[desk.Work]
			case x.life:
				t = circleInk[desk.Life]
			case x.fans:
				t = circleInk[desk.Fans]
			case x.loose:
				t = circleInk[desk.Unsorted]
			default:
				face(name, group, size)
				return
			}
			first := "?"
			for _, r := range name {
				first = string(r)
				break
			}
			ui.Box().Style(s.Width(size), s.Height(size), s.Background(t.tint), s.Align(s.Center), s.Justify(s.Center)).Draw(func(p *ui.Painter, r ui.Rect) {
				if x.work && x.life && !x.gone && key != "me" {
					p.Fill(ui.Rect{X: r.X, Y: r.Y, W: r.W / 2, H: r.H}, circleInk[desk.Life].tint, 0)
					p.Fill(ui.Rect{X: r.X + r.W/2, Y: r.Y, W: r.W / 2, H: r.H}, circleInk[desk.Work].tint, 0)
				}
			}).Children(func() {
				ui.Text(first).Style(s.FontSize(size*0.38), s.FontWeight(s.Semibold), s.TextColor(t.ink), s.NoWrap(true))
			})
		})
	})
	return e
}

// rim is the edge that pictures and letters have in common: a white picture
// ends somewhere too.
func rim(size, radius float32) {
	ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(size), s.Height(size), s.Radius(radius), s.BorderWidth(1), s.BorderColor(rimInk))
}

var rimInk = s.LightDark(s.Hex("#0000001a"), s.Hex("#ffffff24"))

// addressee is the picture of whoever a chat is with: a person by the key, a
// group by the chat.
func (m *Model) addressee(who, chat, name string, size float32) ui.Element {
	if who == "" && chat != "" {
		return m.portrait("chat:"+chat, name, true, size)
	}
	return m.portrait(who, name, false, size)
}

// fan is the key of a commenter.
func (m *Model) fan(name string) string {
	for _, k := range m.web().People {
		for _, x := range k.Sides {
			if x.App == "douyin" && x.Name == name {
				return x.Key
			}
		}
	}
	return ""
}

// likeness is the picture of whoever a chat is with.
func (m *Model) likeness(c desk.Chat, size float32) ui.Element {
	if c.Scope == desk.Group {
		return m.portrait("chat:"+c.ID, c.Name, true, size)
	}
	return m.portrait(c.Who, c.Name, false, size)
}

// keyOf is the key of a contact, as in Net.
func keyOf(c desk.Contact) string {
	if c.App == desk.Lark {
		return c.ID
	}
	return string(c.App) + ":" + c.ID
}
