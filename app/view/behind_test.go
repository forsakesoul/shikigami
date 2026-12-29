package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// With an old shikigami the pages say why they show less, and lead out of it.
func TestBehind(t *testing.T) {
	for _, page := range []string{pageHome, pagePeople} {
		b := open(t, demo.Normal, page)
		if b.tt.HasText(b.m.T.Behind) {
			t.Error(page, "is not behind")
		}
		b.alter(func(x *desk.Snapshot) { x.Net, x.Behind = nil, desk.Renewing })
		b.settle()
		b.has(b.m.T.Behind, b.m.T.BehindNow)
		if b.tt.HasText(b.m.T.BehindDo) {
			t.Error(page, "asks for what goes on already")
		}
		b.alter(func(x *desk.Snapshot) { x.Behind = desk.Old })
		b.settle()
		b.has(b.m.T.BehindSub, b.m.T.BehindDo)
		b.alter(func(x *desk.Snapshot) { x.Behind = desk.NoNewer })
		b.settle()
		b.has(b.m.T.Behind, b.m.T.BehindWait)
		if b.tt.HasText(b.m.T.BehindDo) {
			t.Error(page, "offers an update that there is not")
		}
	}
}
