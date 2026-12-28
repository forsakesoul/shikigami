package link

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

func TestNotices(t *testing.T) {
	shown, taken := make(chan desk.Notice, 1), make(chan []string, 2)
	hooks := &Notices{Show: func(n desk.Notice) { shown <- n }, Take: func(ids []string) { taken <- ids }}
	c := prepare(t, "notices")
	c.Notices = hooks
	c.Start()
	t.Cleanup(c.Close)
	wait := time.After(10 * time.Second)
	select {
	case n := <-shown:
		if want := (desk.Notice{ID: "n1", Title: "标题", Text: "正文", Sound: true, Buttons: true, Group: "g", Image: "x.png"}); n != want {
			t.Errorf("%+v", n)
		}
	case <-wait:
		t.Fatal("nothing came")
	}
	if ids := <-taken; !slices.Equal(ids, []string{"n0", "n2"}) {
		t.Error(ids)
	}
	c.Showed("n1", "denied")
	if ids := <-taken; !strings.Contains(ids[0], `"how":"denied"`) || !strings.Contains(ids[0], `"notice":"n1"`) {
		t.Error(ids)
	}
	if to, err := c.Opened(within(t), "n1"); err != nil || to != (desk.Where{Page: "home", Ask: "n1"}) {
		t.Error(to, err)
	}
}
