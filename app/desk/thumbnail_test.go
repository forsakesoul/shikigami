package desk

import (
	"bytes"
	"image"
	"image/png"
	"testing"
)

func TestPhoneThumbnail(t *testing.T) {
	n := Net{People: []Known{{ID: "p", Accounts: []Handle{{Key: "private"}}}}, Faces: map[string]string{"private": "one.png", "me": "self.png", "other": "secret.png"}}
	if n.ThumbnailFile("p") != "one.png" || n.ThumbnailFile("me") != "self.png" {
		t.Fatal("no image")
	}
	for _, id := range []string{"", "other", "private", "one.png", "../one.png"} {
		if n.ThumbnailFile(id) != "" {
			t.Fatal(id)
		}
	}
	for _, size := range []int{16, 240, 1290} {
		var b bytes.Buffer
		if err := png.Encode(&b, image.NewGray(image.Rect(0, 0, size, size+2))); err != nil {
			t.Fatal(err)
		}
		b.WriteString("private metadata")
		got := Thumbnail(b.Bytes())
		if size > 1280 {
			if got != nil {
				t.Fatal("oversize")
			}
			continue
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(got))
		if err != nil || cfg.Width != min(size, 96) || cfg.Width != cfg.Height || bytes.Contains(got, []byte("private metadata")) {
			t.Fatal("original image exposed or wrong dimensions")
		}
	}
}
