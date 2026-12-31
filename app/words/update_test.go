package words

import (
	"slices"
	"testing"
)

func TestItems(t *testing.T) {
	u := Update{News: map[string]string{
		"1": "chats: A\n\nsettings.links: B: c\nD",
		"2": "Needs shikigami 0.84.0 now. See Shikigami.app! Really? Yes",
		"3": "一句。0.84 两句。",
	}}
	for v, want := range map[string][]Item{
		"1": {{"chats", "A"}, {"settings.links", "B: c"}, {"", "D"}},
		"2": {{"", "Needs shikigami 0.84.0 now."}, {"", "See Shikigami.app!"}, {"", "Really?"}, {"", "Yes"}},
		"3": {{"", "一句。"}, {"", "0.84 两句。"}},
		"4": nil,
	} {
		if got := u.Items(v); !slices.Equal(got, want) {
			t.Errorf("%s: %q", v, got)
		}
	}
}

func TestVersions(t *testing.T) {
	u := Update{News: map[string]string{"0.9.0": "a", "0.10.0": "b", "next": "c"}}
	if got := u.Versions(); !slices.Equal(got, []string{"next", "0.10.0", "0.9.0"}) {
		t.Error(got)
	}
	if u.About("0.9.0") != "0.9.0" || u.About("0.10.1") != "next" {
		t.Error("a version without news of its own")
	}
}

// Every language has the same things for the newest version, or "next", in the same order, on pages
// that there are: they are noted by their place.
func TestNextNews(t *testing.T) {
	pages := []string{"", "assist", "home", "chats", "sessions", "people", "daily", "todos", "dates", "tools", "mail", "douyin", "memory", "settings",
		"settings.general", "settings.links", "settings.ai", "settings.trust", "settings.devices", "settings.about", "settings.island", "settings.rules", "settings.login"}
	newest := For("en").Update.Versions()[0]
	en := For("en").Update.Items(newest)
	for _, tag := range Tags {
		got := For(tag).Update.Items(newest)
		if len(got) != len(en) {
			t.Errorf("%s: %d things, not %d", tag, len(got), len(en))
			continue
		}
		for i, x := range got {
			if x.Page != en[i].Page || !slices.Contains(pages, x.Page) {
				t.Errorf("%s: %q", tag, x)
			}
		}
	}
}
