package view

import (
	"context"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
)

// Keep outstanding reads bounded even on a long contact list. Each bitmap
// belongs to one visible view, never the phone's offline snapshot.
var thumbReads = make(chan struct{}, 3)

func (m *Model) contactPortrait(id, name string, size float32) {
	from, ok := m.svc.(desk.PhonePictures)
	if !onPhone || !ok || id == "" {
		m.portrait(id, name, false, size)
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	ui.OnCleanup(cancel)
	image := ui.NewSignal((*ui.Bitmap)(nil))
	ui.DynamicOn(image.Get, func(b *ui.Bitmap) {
		if b == nil {
			m.portrait(id, name, false, size)
			return
		}
		ui.Box().Style(s.Width(size), s.Height(size), s.Radius(size/2), s.NoShrink(true), s.Overflow(s.Clip), s.Position(s.Relative)).Children(func() {
			ui.Image(b).Fit(ui.Cover).Style(s.Width(size), s.Height(size), s.Radius(size/2))
			rim(size, size/2)
		})
	})
	go func() {
		select {
		case thumbReads <- struct{}{}:
		case <-ctx.Done():
			return
		}
		defer func() { <-thumbReads }()
		if ctx.Err() != nil {
			return
		}
		data := from.PhoneThumbnail(ctx, id)
		if len(data) == 0 || ctx.Err() != nil {
			return
		}
		if b, err := ui.DecodeBitmap(data); err == nil {
			m.post(func() {
				if ctx.Err() == nil {
					image.Set(b)
				}
			})
		}
	}()
}
