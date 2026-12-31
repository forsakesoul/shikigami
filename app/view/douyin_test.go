package view

import (
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func (b *bench) has(texts ...string) {
	b.Helper()
	for _, s := range texts {
		if !b.tt.HasText(s) {
			b.Errorf("%s is missing: %q", s, b.tt.Texts())
		}
	}
}

func (b *bench) account(id string) desk.Account {
	return find(b.m.site().Accounts, func(a desk.Account) bool { return a.ID == id })
}

func (b *bench) comment(id string) desk.Comment {
	return find(b.m.site().Comments, func(c desk.Comment) bool { return c.ID == id })
}

// alter shows the same state with something else in it.
func (b *bench) alter(fn func(x *desk.Snapshot)) {
	x := b.m.snap.Peek()
	site := *x.Douyin
	x.Douyin = &site
	fn(&x)
	b.m.snap.Set(x)
	b.settle()
}

func TestDouyinPage(t *testing.T) {
	b := open(t, demo.Normal, pageDouyin)
	b.has("小满的菜园", "抖音号 balcony_demo · Chrome 用户 生活", "登录有效 · 12 分钟前看过 · 2 条评论没处理",
		"已停止接管。抖音没有登录。在这个 Chrome 用户里重新登录，再回来试。", "盆要多大才够？我种的总是不结果", "正在拟回复…", "已发出", "不明：不确定有没有发出去。请打开作品看一眼，式神不会重发。")
	if !b.tt.Checked("接管 小满的菜园") || b.tt.Checked("接管 陶土与火") {
		t.Error("one is covered, the other stopped")
	}
}

// From nothing to an account, with the mouse alone.
func TestDouyinAdd(t *testing.T) {
	b := open(t, demo.Empty, pageDouyin)
	b.has("还没有抖音账号")
	b.click("添加账号")
	b.has("选一个 Chrome 用户", "没连上。点「连接」会打开这个 Chrome 用户的窗口")
	b.click("连接 家里人")
	b.click("登录抖音 家里人")
	b.has("在 Chrome 用户「家里人」里登录抖音")
	b.click("我登录好了")
	b.has("抖音号 new_demo · Chrome 用户 家里人", "还没看过评论 · 没有要处理的评论")
	if b.tt.Checked("接管 陶土与火 2") {
		t.Error("covered without being asked")
	}
}

// Covering says what may happen, and does nothing without the yes.
func TestDouyinCover(t *testing.T) {
	b := open(t, demo.Normal, pageDouyin)
	b.click("接管 陶土与火")
	b.has("抖音可能限制自动操作的账号，风险不能排除。打开后式神会不定时看新评论，拟好回复给你看，不会自己发送。")
	b.click("取消")
	if b.tt.Checked("接管 陶土与火") || !b.account("y2").Stopped {
		t.Error("on without a yes")
	}
	b.click("接管 小满的菜园")
	if b.account("y1").On || b.m.question.Peek() != nil {
		t.Error("turning it off asks nothing")
	}
	b.click("移除… 小满的菜园")
	b.click("移除")
	if b.account("y1").ID != "" || len(b.m.site().Accounts) != 1 {
		t.Error("still there")
	}
}

func TestDouyinReply(t *testing.T) {
	b := open(t, demo.Normal, pageDouyin)
	draft := b.comment("k1").Draft
	b.click("发送 阿木")
	if c := b.comment("k1"); c.State != desk.CommentSent || c.Reply != draft {
		t.Errorf("%+v", c)
	}
	b.click("不用回 一只橘猫")
	if b.comment("k2").ID != "" {
		t.Error("still there")
	}
	b.click("知道了 Lena")
	if b.comment("k4").ID != "" {
		t.Error("still there")
	}
}

// Nothing can be sent twice, while another one is on its way, empty or during a pause.
func TestDouyinNoSending(t *testing.T) {
	send := func(b *bench) {
		_ = b.tt.Click("发送 阿木")
		b.settle()
		if c := b.comment("k1"); c.State != desk.CommentOpen {
			b.Errorf("sent: %+v", c)
		}
	}
	b := open(t, demo.Paused, pageDouyin)
	b.has("已全部暂停，不看评论，也不发回复。")
	send(b)
	b = open(t, demo.Normal, pageDouyin)
	b.alter(func(x *desk.Snapshot) {
		x.Douyin.Comments = []desk.Comment{x.Douyin.Comments[0], x.Douyin.Comments[1]}
		x.Douyin.Comments[1].State = desk.CommentSending
	})
	send(b)
	b = open(t, demo.Normal, pageDouyin)
	_ = b.tt.Click("发送 一只橘猫") // no draft yet
	b.settle()
	if b.comment("k2").State != desk.CommentOpen {
		t.Error("sent nothing")
	}
}

// Ten minutes for all accounts together: the page says how long it still takes.
func TestDouyinWait(t *testing.T) {
	b := open(t, demo.Normal, pageDouyin)
	b.click("看新评论 小满的菜园")
	b.has("刚看过抖音，再过 10 分钟才能看下一次。看得太勤，账号可能被限制，几个账号合起来算。")
	read := b.account("y2").Read
	_ = b.tt.Click("看新评论 陶土与火")
	b.settle()
	if !b.account("y2").Read.Equal(read) {
		t.Error("looked at once more")
	}
	b.m.now.Set(time.Now().Add(11 * time.Minute))
	b.settle()
	if b.tt.HasText("刚看过抖音，再过 10 分钟才能看下一次。看得太勤，账号可能被限制，几个账号合起来算。") {
		t.Error("still waits")
	}
}

func TestDouyinNeeds(t *testing.T) {
	b := open(t, demo.Normal, pageDouyin)
	b.alter(func(x *desk.Snapshot) { x.Fault = desk.Stopped })
	b.has("值班没有在运行。现在打开接管也不会生效：不会自动看评论，也不会拟回复。", "启动值班")
	b.alter(func(x *desk.Snapshot) { x.Fault, x.Douyin.Installed = desk.NoFault, false })
	b.has("要先装 chrome-use，式神靠它打开你的 Chrome。装好以后回到这里。", "去安装")
}

// macOS did not let us see who uses Chrome: that is not the same as nobody.
func TestDouyinNotAllowed(t *testing.T) {
	b := open(t, demo.Empty, pageDouyin)
	b.click("添加账号")
	b.alter(func(x *desk.Snapshot) { x.Douyin.Browsers, x.Douyin.Unlisted = nil, true })
	b.has(b.m.T.Douyin.NotAllowed, "刷新")
	b.alter(func(x *desk.Snapshot) { x.Douyin.Unlisted = false })
	b.has(b.m.T.Douyin.NoBrowsers)
}

// The overview leads here; a service from before this has no page for it.
func TestDouyinFromHome(t *testing.T) {
	b := open(t, demo.Normal, pageHome)
	b.has("接管了 1 个账号，3 条评论没处理")
	b.click("去看看")
	if b.m.Page() != pageDouyin {
		t.Error(b.m.Page())
	}
	b.m.Go(pageHome)
	x := b.m.snap.Peek()
	x.Douyin = nil
	b.m.snap.Set(x)
	b.settle()
	if s := strings.Join(b.tt.Texts(), " "); strings.Contains(s, "抖音") {
		t.Error("a page with nothing behind it")
	}
}

func TestDouyinToday(t *testing.T) {
	b := open(t, demo.Normal, pageDouyin)
	b.has("今天", "2 条没回 · 1 条值得你亲自回", "这周新来 12 人 · 常来 5 人 · 1 人隔了很久又来了 · 2 个常来的人很久没来", "常来，评论过 7 次")
	b.click("不用回 阿木")
	b.has("1 条没回")
	b.alter(func(x *desk.Snapshot) {
		x.Douyin.Comments = []desk.Comment{{ID: "k9", Account: "y1", From: "X", Text: "…", State: desk.CommentOpen, Watch: "distress", Why: "care"}}
	})
	b.has("可能需要帮助", "这条请你亲自看。式神不替你拟，对方可能需要帮助。")
	b.alter(func(x *desk.Snapshot) { x.Douyin.Today = nil })
	if strings.Contains(strings.Join(b.tt.Texts(), " "), "这周新来") {
		t.Error("an older service has no numbers")
	}
}

// Somebody without an account does not see the page, and still gets to it.
func TestDouyinHidden(t *testing.T) {
	shown := func(b *bench) bool { return strings.Contains(strings.Join(b.tt.Texts(), " "), b.m.T.Douyin.Name) }
	b := open(t, demo.Empty, pageHome)
	if shown(b) {
		t.Error("on the overview of somebody without an account")
	}
	b.m.Go(pageSettings)
	b.settle()
	b.click(b.m.T.Douyin.See + " " + b.m.T.Douyin.Name) // offered there to those who read Chinese
	b.has(b.m.T.Douyin.None)
	b.speak("en")
	b.m.Go(pageSettings)
	b.settle()
	if shown(b) {
		t.Error("a page for nobody")
	}
	b.m.Go(pageDouyin)
	b.settle()
	b.has(b.m.T.Douyin.None)
	b.m.Go(pageHome)
	b.settle()
	if shown(b) {
		t.Error("still there after a look")
	}
	b.alter(func(x *desk.Snapshot) { x.Douyin.Accounts = []desk.Account{{ID: "y1", Name: "X"}} })
	if !shown(b) {
		t.Error("an account, and no way to it")
	}
}
