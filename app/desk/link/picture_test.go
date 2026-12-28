package link

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
)

func TestPicture(t *testing.T) {
	dir := t.TempDir()
	put := func(name string, side int) string {
		var b bytes.Buffer
		if err := png.Encode(&b, image.NewGray(image.Rect(0, 0, side, 2))); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, name), b.Bytes(), 0o600); err != nil {
			t.Fatal(err)
		}
		return name
	}
	good := put(strings.Repeat("a", 32)+".png", 40)
	wide := put(strings.Repeat("b", 32)+".png", 5000)
	put("notes.png", 40)
	c := &Client{snap: &desk.Snapshot{Net: &desk.Net{Pictures: dir}}}
	if len(c.Picture(good)) == 0 {
		t.Error("nothing for a picture that is there")
	}
	for _, x := range []string{"", "notes.png", "../" + good, wide, strings.Repeat("c", 32) + ".png"} {
		if c.Picture(x) != nil {
			t.Errorf("%q was read", x)
		}
	}
	// On a phone the files are somewhere else.
	c.Dial = func(context.Context) (io.ReadWriteCloser, error) { return nil, nil }
	if c.Picture(good) != nil {
		t.Error("read for another machine")
	}
}
