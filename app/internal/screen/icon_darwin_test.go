package screen

import "testing"

// Finder is on every Mac.
func TestIcon(t *testing.T) {
	programs["finder"] = []string{"com.example.none", "com.apple.finder"}
	defer delete(programs, "finder")
	got := Icon("finder", 64)
	if got == nil {
		t.Fatal("no icon")
	}
	if b := got.Bounds(); b.Dx() < 64 || b.Dx() > 256 || b.Dx() != b.Dy() {
		t.Errorf("size %v", b)
	}
	if _, _, _, a := got.At(got.Bounds().Dx()/2, got.Bounds().Dy()/2).RGBA(); a == 0 {
		t.Error("nothing is drawn")
	}
	if Icon("nothing", 64) != nil {
		t.Error("an icon of no app")
	}
}
