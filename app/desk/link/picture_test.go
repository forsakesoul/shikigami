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

func TestContactThumbnail(t *testing.T) {
	file := strings.Repeat("b", 32) + ".png"
	dir := t.TempDir()
	var raw bytes.Buffer
	if err := png.Encode(&raw, image.NewRGBA(image.Rect(0, 0, 200, 120))); err != nil {
		t.Fatal(err)
	}
	raw.WriteString("private")
	if err := os.WriteFile(filepath.Join(dir, file), raw.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	c := &Client{snap: &desk.Snapshot{Net: &desk.Net{People: []desk.Known{{ID: "p", Accounts: []desk.Handle{{Key: "account"}}}}, Pictures: dir, Faces: map[string]string{"account": file}}}}
	for _, id := range []string{file, "../" + file, "account", "unknown", ""} {
		if c.ContactThumbnail(id) != nil {
			t.Fatal("unlisted person")
		}
	}
	small := c.ContactThumbnail("p")
	size, err := png.DecodeConfig(bytes.NewReader(small))
	if err != nil || size.Width != 96 || size.Height != 96 || bytes.Contains(small, []byte("private")) {
		t.Fatal("not a thumbnail")
	}
}
