package view

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/egoist/mygo/ui"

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
	b.has("Claude Code 的额度用完了。等额度恢复以后再点一次，看过的不会重看。")
	for _, lang := range []string{"zh-Hans", "en", "ja", "es"} {
		w := words.For(lang).Round
		for _, why := range []string{"no_cli", "no_account", "tool", "unread", "service", "cut", "start", "old", "signin", "key", "net", "model", "quota", "slow", "failed"} {
			if w.Troubles[why] == "" {
				t.Errorf("%s has no words for %s", lang, why)
			}
		}
		for _, why := range []string{"no_cli", "no_account", "tool", "unread", "start", "old", "signin", "model"} {
			if w.Asks[why] == "" {
				t.Errorf("%s says nothing to copy for %s", lang, why)
			}
		}
	}
}

// The notice goes when the user closes it, and an empty page has the button
// once.
func TestRoundTroubleGoes(t *testing.T) {
	b := open(t, demo.Empty, pageMail)
	x := b.m.snap.Peek()
	mail, r := *x.Mail, *x.Mail.Round
	r.Trouble = "no_cli"
	mail.Round, x.Mail = &r, &mail
	b.m.snap.Set(x)
	b.settle()
	if dir := os.Getenv("SHOTS"); dir != "" {
		b.tt = ui.NewTester(b.m.Main, 1080, 760)
		b.settle()
		shoot(t, filepath.Join(dir, "mail-notice.png"), b.tt.Image())
	}
	w := b.m.T.Round
	b.has(w.Troubles["no_cli"], w.Asks["no_cli"], w.CopyAsk)
	n := 0
	for _, s := range b.tt.Texts() {
		if s == w.Start {
			n++
		}
	}
	if n != 1 {
		t.Errorf("the button is there %d times", n)
	}
	b.click(b.m.T.Update.Close)
	if b.tt.HasText(w.Asks["no_cli"]) {
		t.Error("the notice stays")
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

// Every finding can be read here, and a deadline noted.
func TestRoundActs(t *testing.T) {
	b := open(t, demo.Normal, pageMail)
	b.has("看信", "在 Gmail 里打开", "记提醒")
	b.click("看信 诺拉")
	if !b.m.reads("r1") {
		t.Fatal("not open")
	}
	b.has("收起")
	b.click("看信 诺拉")
	if b.m.reads("r1") {
		t.Fatal("still open")
	}
	b.click("记提醒 " + b.m.round().Items[1].Who)
	b.has("已记进日程")
}

// The AI's groups each open one session, and so do the mails that the user
// ticks.
func TestRoundSessions(t *testing.T) {
	b := open(t, demo.Normal, pageMail)
	working := func() (out []string) {
		for _, x := range b.m.round().Items {
			if x.Working {
				out = append(out, x.ID)
			}
		}
		return
	}
	b.has("十月活动 · 2", "单独的", "2 封一起开会话", "开会话处理")
	b.m.chosen.Set(map[string]bool{"r1": true, "r3": true, "r4": true, "gone": true})
	b.settle()
	b.has("取消选择")
	b.click("3 封一起开会话")
	if got := working(); !slices.Equal(got, []string{"r1", "r3", "r4"}) || len(b.m.ticked()) != 0 {
		t.Fatalf("%v", got)
	}
	b.has("去会话", "再过一遍")
	b.click("开会话处理 十月活动")
	if got := working(); len(got) != 4 {
		t.Fatalf("%v", got)
	}
}
