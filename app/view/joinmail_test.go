package view

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

// Without a mailbox the page has one button, which connects one. After that
// it asks whether to go through it now.
func TestMailJoin(t *testing.T) {
	b := open(t, demo.Empty, pageMail)
	w := b.m.T.Round
	x := b.m.snap.Peek()
	mail, r := *x.Mail, *x.Mail.Round
	r.Boxes, r.Trouble = nil, "no_account"
	mail.Round, x.Mail = &r, &mail
	b.m.snap.Set(x)
	b.settle()
	b.has(w.JoinFirst, w.JoinSub, w.Connect)
	if b.tt.HasText(w.Start) || b.tt.HasText(w.CopyAsk) {
		t.Errorf("more than one way on: %q", b.tt.Texts())
	}
	shots := os.Getenv("SHOTS")
	if shots != "" {
		shoot(t, filepath.Join(shots, "join-mail-page.png"), b.tt.Image())
	}
	b.click(w.Connect)
	b.has("work@example.com", "Mail")
	if shots != "" {
		shoot(t, filepath.Join(shots, "join-mail-pick.png"), b.tt.Image())
	}
	b.click(b.m.T.Apps.Connect + " work@example.com")
	b.settle()
	if q := b.m.question.Peek(); b.m.steps.Peek() != nil || q == nil || q.Action.Do != desk.MailRound {
		t.Fatalf("does not ask whether to go through it: %+v", q)
	}
}

// The clipboard is let go of after a while, with the window still open.
func TestMailWatchEnds(t *testing.T) {
	old := watchFor
	watchFor = 0
	t.Cleanup(func() { watchFor = old })
	var pages []string
	copy, _ := pasteboard(t, &pages)
	b := open(t, demo.Normal, pageSettings)
	b.m.svc = oneStep{b.m.svc, desk.Joined{Next: "code", Text: "a code", Ask: []desk.Blank{{Label: "Code", Secret: true, Like: "[a-z]{16}"}}, Link: &desk.Link{URL: "https://example.com/", Label: "to the page"}}}
	b.m.connect(desk.Slack)
	b.settle()
	b.settle()
	b.click("to the page")
	b.settle()
	b.settle()
	copy("abcdefghijklmnop")
	b.settle()
	if b.m.steps.Peek() == nil || b.tt.HasText(b.m.T.Apps.Steps.Watching) {
		t.Error("still looks at the clipboard")
	}
}

// A mailbox is let go of only after a yes.
func TestMailCut(t *testing.T) {
	b := open(t, demo.Normal, pageMail)
	cut := b.m.T.Apps.Steps.Cut
	b.click(cut + " me@example.com")
	q := b.m.question.Peek()
	if q == nil || q.Action.Do != desk.MailCut || q.Detail == "" || len(b.m.round().Boxes) != 1 {
		t.Fatalf("not asked first: %+v", q)
	}
	if dir := os.Getenv("SHOTS"); dir != "" {
		shoot(t, filepath.Join(dir, "cut-mail.png"), b.tt.Image())
	}
	b.click(cut)
	if len(b.m.round().Boxes) != 0 {
		t.Error("still there")
	}
}

// nextStep is a service that keeps what it was asked.
type nextStep struct {
	oneStep
	asked *[]string
}

func (s nextStep) Join(ctx context.Context, app desk.App, field, key string) (desk.Joined, error) {
	*s.asked = append(*s.asked, field)
	return s.oneStep.Join(ctx, app, field, key)
}

// A page that the service opens is not opened here as well, and the code
// copied there still comes in.
func TestMailPageByService(t *testing.T) {
	var pages, asked []string
	copy, _ := pasteboard(t, &pages)
	b := open(t, demo.Normal, pageSettings)
	b.m.svc = nextStep{oneStep{b.m.svc, desk.Joined{Next: "code", Text: "a code", Ask: []desk.Blank{{Label: "Code", Secret: true, Like: "[a-z]{16}"}}, Link: &desk.Link{URL: "https://example.com/", Label: "to the page", Next: "page"}}}, &asked}
	b.m.connect(desk.Slack)
	b.settle()
	b.settle()
	b.click("to the page")
	b.settle()
	b.settle()
	copy("abcdefghijklmnop")
	b.settle()
	b.settle()
	if len(pages) != 0 || !slices.Equal(asked, []string{"start", "page", "code"}) {
		t.Errorf("opened %v, asked %v", pages, asked)
	}
}
