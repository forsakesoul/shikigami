package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// What was seen in the user's messages says so, and one click changes it.
func TestPronoun(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	of := func(key string) desk.Part { return b.m.owner(key).Side(key).Of("pron") }
	w := b.m.T.Prons
	b.click("林知夏")
	b.has(w.Label, "她", b.m.T.Recall.Likely)
	b.click(w.Label + " 她")
	b.has(w.Seen)
	b.click("不指定")
	if p := of("p1"); p.Text != "they" || !p.Sure {
		t.Fatalf("%+v", p)
	}
	b.click(b.m.T.Undo)
	if p := of("p1"); p.Text != "she" || p.Sure {
		t.Fatalf("%+v", p)
	}
}

// Several at once, whether they are known from work or not.
func TestPronounTogether(t *testing.T) {
	b := open(t, demo.Normal, pagePeople)
	b.click("名单")
	b.click("一起改 白鹭")
	b.click("一起改 小满")
	b.has("选了 1 人")
	b.click(b.m.T.Net.SetFor)
	b.click(b.m.T.Prons.Label)
	b.has("选了 2 人")
	b.click(b.m.T.Net.NotSet)
	b.click("她")
	b.click(b.m.T.Net.Apply)
	for _, key := range []string{"p4", "wechat:p6"} {
		if p := b.m.owner(key).Side(key).Of("pron"); p.Text != "she" || !p.Sure {
			t.Errorf("%s: %+v", key, p)
		}
	}
}
