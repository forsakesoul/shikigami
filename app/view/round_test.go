package view

import (
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
)

// The first time asks, and says what is read, by whom, and what stays as it is.
func TestRoundAsksOnce(t *testing.T) {
	b := open(t, demo.Empty, pageMail)
	b.has("让 AI 替你看一遍邮件")
	b.click("让 AI 过一遍")
	q := b.m.question.Peek()
	if q == nil || q.Action.Do != desk.MailRound || q.Detail != "me@example.com" || b.m.round().Running {
		t.Fatalf("not asked first: %+v", q)
	}
	b.has("me@example.com")
	b.click("取消")
	if b.m.round().Running {
		t.Fatal("it runs without a yes")
	}
	if _, err := b.d.Do(t.Context(), desk.Action{Do: desk.MailRound}); err != nil {
		t.Fatal(err)
	}
}

func TestRoundFindings(t *testing.T) {
	b := open(t, demo.Normal, pageMail)
	b.has("诺拉", "等你回", "要确认报价单里的数量", "已经问了第二次，还没人回", "有期限", "像是漏看了", "涉及密码或验证码，AI 只看了标题", "再过一遍")
	draft := "数量我看过了，按 […] 件来。报价单请更新后再发我一份。"
	if b.tt.HasText(draft) {
		t.Error("the draft shows unasked")
	}
	b.click("看草稿 诺拉")
	b.has(draft, "方括号里的要你自己填")
	b.click("不用管 诺拉")
	if len(b.m.round().Items) != 3 || b.tt.HasText("要确认报价单里的数量") || b.m.question.Peek() != nil {
		t.Errorf("still there: %q", b.tt.Texts())
	}
}

func TestRoundStops(t *testing.T) {
	b := open(t, demo.Trial, pageMail)
	b.has("正在看，40 / 96 封")
	b.click("停下")
	if r := b.m.round(); r.Running || !r.Stopped {
		t.Fatalf("%+v", r)
	}
	b.has("再过一遍")
}

// Every reason has words, and what the user cannot do in the app has a
// sentence to copy instead of a command to type.
func TestRoundTroubles(t *testing.T) {
	b := open(t, demo.Offline, pageMail)
	b.has("Codex 的额度用完了。等额度恢复以后再点一次，看过的不会重看。")
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		w := words.For(lang).Round
		for _, why := range []string{"no_cli", "no_account", "unread", "service", "cut", "start", "old", "signin", "model", "quota", "slow", "failed"} {
			if w.Troubles[why] == "" {
				t.Errorf("%s has no words for %s", lang, why)
			}
		}
		for _, why := range []string{"no_cli", "no_account", "unread", "start", "old", "signin", "model"} {
			if w.Asks[why] == "" {
				t.Errorf("%s says nothing to copy for %s", lang, why)
			}
		}
	}
}

// An older service knows no round: the page is as it was.
func TestNoRound(t *testing.T) {
	b := open(t, demo.Normal, pageMail)
	x := b.m.snap.Peek()
	x.Mail = &desk.Mailbox{Items: x.Mail.Items}
	b.m.snap.Set(x)
	b.settle()
	if b.tt.HasText("再过一遍") || b.tt.HasText("让 AI 过一遍") {
		t.Error("a button with nothing behind it")
	}
}
