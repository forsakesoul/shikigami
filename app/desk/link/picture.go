package link

import (
	"bytes"
	"context"
	"encoding/json"
	"github.com/leeguooooo/shikigami/app/desk"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"time"

	_ "golang.org/x/image/webp"
)

var pictureName = regexp.MustCompile(`^[0-9a-f]{32}\.(png|jpg|gif|webp)$`)

const (
	pictureBytes = 512 << 10
	pictureSide  = 1280
	// pictureWithin is how long one may take from another Mac.
	pictureWithin = 30 * time.Second
)

// Picture is one of the files in Net.Faces, where the service keeps them on
// its Mac. What is too large is none: it came from somebody else. From another
// Mac it comes over the connection, and stays in memory.
func (c *Client) Picture(file string) []byte {
	if !pictureName.MatchString(file) {
		return nil
	}
	if c.Dial != nil {
		ctx, cancel := context.WithTimeout(context.Background(), pictureWithin)
		defer cancel()
		got, err := c.call(ctx, map[string]any{"do": "picture", "file": file})
		var ok struct{ Picture []byte }
		if err != nil || json.Unmarshal(got.OK, &ok) != nil {
			return nil
		}
		return sound(ok.Picture)
	}
	c.mu.Lock()
	dir := ""
	if c.snap != nil && c.snap.Net != nil {
		dir = c.snap.Net.Pictures
	}
	c.mu.Unlock()
	if dir == "" {
		return nil
	}
	f, err := os.Open(filepath.Join(dir, file))
	if err != nil {
		return nil
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, pictureBytes+1))
	if err != nil {
		return nil
	}
	return sound(data)
}

// sound is a picture that is not too large, or nil.
func sound(data []byte) []byte {
	if len(data) == 0 || len(data) > pictureBytes {
		return nil
	}
	size, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || size.Width > pictureSide || size.Height > pictureSide {
		return nil
	}
	return data
}

// ContactThumbnail is called only on the paired Mac. A request contains a
// person identifier, never a file name or a location supplied by the phone.
func (c *Client) ContactThumbnail(id string) []byte {
	if c.Dial != nil {
		return nil
	}
	c.mu.Lock()
	s := c.snap
	c.mu.Unlock()
	if s == nil {
		return nil
	}
	name := s.Net.ThumbnailFile(id)
	if name == "" {
		return nil
	}
	return desk.Thumbnail(c.Picture(name))
}

func (c *Client) PhoneThumbnail(ctx context.Context, id string) []byte {
	if c.Dial == nil || id == "" {
		return nil
	}
	got, err := c.call(ctx, map[string]any{"do": "phone-thumbnail", "key": id})
	var reply struct{ Thumbnail []byte }
	if err != nil || len(got.OK) > 65536 || json.Unmarshal(got.OK, &reply) != nil {
		return nil
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(reply.Thumbnail))
	if err != nil || cfg.Width != cfg.Height || cfg.Width > desk.ThumbnailSide {
		return nil
	}
	return reply.Thumbnail
}
