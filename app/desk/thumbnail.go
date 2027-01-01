package desk

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"image"
	"image/png"
	"strings"

	"golang.org/x/image/draw"
)

// PhonePictures provides small, freshly encoded contact images, never paths.
type PhonePictures interface {
	PhoneThumbnail(context.Context, string) []byte
}

const ThumbnailSide = 96

// ThumbnailFile resolves only a visible person's card or the owner. The
// phone library masks single-account IDs with the same alias on its maps.
func (n *Net) ThumbnailFile(id string) string {
	if n == nil || len(id) == 0 || len(id) > 800 {
		return ""
	}
	if id == "me" {
		return n.Faces["me"]
	}
	for _, k := range n.People {
		if k.ID != id {
			if !strings.HasPrefix(id, "card-") {
				continue
			}
			sum := sha256.Sum256([]byte("phone-library\nperson\n" + k.ID))
			if "card-"+hex.EncodeToString(sum[:12]) != id {
				continue
			}
		}
		for _, h := range k.Accounts {
			if file := n.Faces[h.Key]; file != "" {
				return file
			}
		}
		return n.Faces[k.ID]
	}
	return ""
}

// Thumbnail crops before resampling. Always encode new pixels, even for a
// small source, so metadata and additional frames never travel to the phone.
func Thumbnail(data []byte) []byte {
	if len(data) == 0 || len(data) > 512<<10 {
		return nil
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width > 1280 || cfg.Height > 1280 || cfg.Width < 1 || cfg.Height < 1 {
		return nil
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil
	}
	b := img.Bounds()
	side := min(b.Dx(), b.Dy())
	size := min(side, ThumbnailSide)
	start := b.Min.Add(image.Pt((b.Dx()-side)/2, (b.Dy()-side)/2))
	dst := image.NewRGBA(image.Rect(0, 0, size, size))
	draw.ApproxBiLinear.Scale(dst, dst.Bounds(), img, image.Rectangle{Min: start, Max: start.Add(image.Pt(side, side))}, draw.Src, nil)
	var out bytes.Buffer
	if png.Encode(&out, dst) != nil {
		return nil
	}
	return out.Bytes()
}
