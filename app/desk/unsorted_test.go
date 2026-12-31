package desk

import (
	"encoding/json"
	"testing"
)

// Older apps read a private circle and nothing else, this one that nobody
// sorted them.
func TestUnsorted(t *testing.T) {
	var n Net
	if err := json.Unmarshal([]byte(`{"people":[{"id":"a","seldom":true,"sides":[{"circle":"life","unsorted":true,"key":"telegram:1","name":"白鹭"}]},{"id":"b","sides":[{"circle":"life","key":"b"},{"circle":"life","unsorted":true,"key":"c"}]}],"heard":[{"id":"h","circle":"life","unsorted":true,"name":"江野"}]}`), &n); err != nil {
		t.Fatal(err)
	}
	a, b := n.People[0], n.People[1]
	if !a.Seldom || !a.In(Unsorted) || a.In(Life) || a.Sides[0].Key != "telegram:1" || a.Sides[0].Name != "白鹭" {
		t.Errorf("%+v", a)
	}
	if b.In(Unsorted) || !b.In(Life) {
		t.Errorf("%+v", b)
	}
	if h := n.Heard[0]; h.Circle != Unsorted || h.Name != "江野" {
		t.Errorf("%+v", h)
	}
}
