package screen

import (
	"bytes"
	"image"
	"image/png"
	"unsafe"

	"github.com/ebitengine/purego/objc"
)

// Icon is the icon of a chat app as it is installed on this Mac, about size
// pixels wide, nil where it is not. None of them comes with Shikigami. It
// belongs on the main thread.
func Icon(app string, size int) (img image.Image) {
	if !load() {
		return nil
	}
	pool(func() {
		space := class("NSWorkspace").Send(sel("sharedWorkspace"))
		for _, id := range programs[app] {
			at := space.Send(sel("URLForApplicationWithBundleIdentifier:"), text(id))
			if at == 0 {
				continue
			}
			icon := space.Send(sel("iconForFile:"), at.Send(sel("path")))
			box := nsRect{W: float64(size), H: float64(size)}
			drawn := icon.Send(sel("CGImageForProposedRect:context:hints:"), unsafe.Pointer(&box), objc.ID(0), objc.ID(0))
			if drawn == 0 {
				continue
			}
			rep := class("NSBitmapImageRep").Send(sel("alloc")).Send(sel("initWithCGImage:"), drawn)
			const asPNG = 4
			data := rep.Send(sel("representationUsingType:properties:"), asPNG, class("NSDictionary").Send(sel("dictionary")))
			if n := objc.Send[int](data, sel("length")); n > 0 {
				raw := unsafe.Slice(objc.Send[*byte](data, sel("bytes")), n)
				img, _ = png.Decode(bytes.NewReader(raw))
			}
			rep.Send(sel("release"))
			if img != nil {
				return
			}
		}
	})
	return img
}
