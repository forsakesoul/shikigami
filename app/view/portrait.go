package view

import (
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

// owner is the person behind the key of an account.
func (m *Model) owner(key string) desk.Known {
	if key == "" {
		return desk.Known{}
	}
	return find(m.web().People, func(k desk.Known) bool { return k.ID == key || k.Side(key).Key != "" })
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

func (m *Model) bitmap(file string) *ui.Bitmap {
	if file == "" {
		return nil
	}
	b, seen := m.bitmaps[file]
	if !seen {
		if from, ok := m.svc.(pictures); ok {
			if data := from.Picture(file); len(data) > 0 {
				b, _ = ui.DecodeBitmap(data)
			}
		}
		m.bitmaps[file] = b
	}
	return b
}

// portrait is somebody's picture, or the first letter of the name on the
// color of the circle they are in. Who is known from work and from private
// life has both colors.
func (m *Model) portrait(key, name string, group bool, size float32) ui.Element {
	type shown struct {
		file       string
		work, life bool
		fans       bool
	}
	of := func() shown {
		k := m.owner(key)
		return shown{m.pictureOf(key), k.In(desk.Work) && k.ID != "", k.In(desk.Life) && k.ID != "", k.In(desk.Fans) && k.ID != ""}
	}
	radius := size / 2
	if group {
		radius = size * 0.28
	}
	e := ui.Box().Style(s.Width(size), s.Height(size), s.Radius(radius), s.NoShrink(true), s.Overflow(s.Clip), s.Position(s.Relative))
	e.Children(func() {
		defer rim(size, radius)
		ui.DynamicOn(of, func(x shown) {
			if b := m.bitmap(x.file); b != nil {
				ui.Image(b).Fit(ui.Cover).Style(s.Width(size), s.Height(size), s.Radius(radius))
				return
			}
			var t tone
			switch {
			case key == "me":
				t = meTone
			case x.work && x.life:
				t = tone{s.Palette.Text, s.Transparent}
			case x.work:
				t = circleInk[desk.Work]
			case x.life:
				t = circleInk[desk.Life]
			case x.fans:
				t = circleInk[desk.Fans]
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
				if x.work && x.life && key != "me" {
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
