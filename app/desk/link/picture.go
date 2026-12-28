package link

import (
	"bytes"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"os"
	"path/filepath"
	"regexp"

	_ "golang.org/x/image/webp"
)

var pictureName = regexp.MustCompile(`^[0-9a-f]{32}\.(png|jpg|gif|webp)$`)

const (
	pictureBytes = 512 << 10
	pictureSide  = 1280
)

// Picture is one of the files in Net.Faces, where the service keeps them on
// this Mac. What is too large is none: it came from somebody else.
func (c *Client) Picture(file string) []byte {
	c.mu.Lock()
	dir := ""
	if c.snap != nil && c.snap.Net != nil && c.Dial == nil {
		dir = c.snap.Net.Pictures
	}
	c.mu.Unlock()
	if dir == "" || !pictureName.MatchString(file) {
		return nil
	}
	f, err := os.Open(filepath.Join(dir, file))
	if err != nil {
		return nil
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, pictureBytes+1))
	if err != nil || len(data) > pictureBytes {
		return nil
	}
	size, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || size.Width > pictureSide || size.Height > pictureSide {
		return nil
	}
	return data
}
