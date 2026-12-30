package view

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// Nobody needs Lark. For somebody who has none, every page is gone through in
// every language, and Lark may be named only where these say so: in the list of
// chat apps to choose from, and where something can be learned from Lark alone.
// A new feature that sends people to Lark fails here. Give it another way, and
// do not add it to the list.
func TestEveryPageWithoutLark(t *testing.T) {
	for _, tag := range words.Tags {
		for _, page := range []string{pageHome, pageChats, pageSessions, pageMail, pageDaily, pageDouyin, pagePeople, pageTodos, pageDates, pageMemory, pageSettings} {
			t.Run(tag+"/"+page, func(t *testing.T) {
				b := open(t, demo.NoLark, page)
				b.speak(tag)
				w := b.m.T
				lark := w.Net.Apps["lark"]
				may := []string{lark, w.Apps.LarkOff, w.Apps.Connect + " " + lark, w.Apps.SignIn + " " + lark, w.Apps.GoConnect, w.Apps.Who, w.Apps.WhoSub, w.KeepLearning, w.Apps.LearnOnly}
				for _, s := range b.tt.Texts() {
					if strings.Contains(s, lark) && !slices.Contains(may, s) {
						t.Errorf("speaks of Lark: %q", s)
					}
				}
			})
		}
		// What is shown when nothing runs yet leads on without Lark, too.
		if s := fmt.Sprint(words.For(tag).Failures[desk.NotSetUp]); strings.Contains(s, words.For(tag).Net.Apps["lark"]) {
			t.Errorf("%s: %q", tag, s)
		}
	}
}
