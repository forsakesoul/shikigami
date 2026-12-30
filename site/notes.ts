// What docs/releases does not have: headings of its sections in other languages, and whole versions that were written in
// English only. The notes themselves stay in docs/releases (changelog.ts); from 0.85.0 on they bring Chinese, Japanese and
// Spanish along, and Korean is here.

/** The English heading of a section, and what stands above its Chinese, Japanese, Spanish or Korean text. */
export const TITLES: Record<string, Partial<Record<string, string>>> = {
  "An anonymous count, and how to turn it off": { zh: "匿名统计，随时能关", ja: "匿名の集計と、オフにする方法", es: "Un recuento anónimo, y cómo desactivarlo", ko: "익명 집계와 끄는 방법" },
  "Recommended programs, installed in one go": { zh: "推荐的程序，一次装好", ja: "おすすめのプログラムをまとめて導入", es: "Los programas recomendados, de una vez", ko: "추천 프로그램을 한 번에 설치" },
};

/** By section: joined to the text of docs/releases as if it stood there. */
export const SECTIONS: Record<string, Partial<Record<string, string>>> = {
  "An anonymous count, and how to turn it off": {
    ko: "이 버전부터 컴퓨터마다 하루에 많아야 한 번 익명 집계를 보냅니다. 시키가미와 앱의 버전, 시스템과 칩, 언어, 연결한 채팅 앱의 종류, 당번을 켰는지, 설치한 주, 이번 주와 이번 달에 처음인지가 전부입니다. 번호, 계정, 이름, 대화 내용은 보내지 않습니다. 서버는 네트워크 주소로 나라만 알아내고 주소는 저장하지 않으며 합계만 남깁니다. 앱의 첫 화면이나 내 터미널에서 설명을 본 뒤 24시간이 지나야 시작합니다. 다음에 보낼 내용은 `shikigami stats show`로 보고, 끄려면 `shikigami stats off`나 앱의 Settings > General을 씁니다. 완전히 막는 방법은 [개인정보 처리방침](https://shikigami.leeguoo.com/ko/privacy/)에 있습니다.",
  },
  "Recommended programs, installed in one go": {
    ko: "처음 열면 시키가미와 함께 쓰면 좋지만 아직 컴퓨터에 없는 프로그램이 나옵니다. Rex, chrome-use, ocs, 채팅 앱에 필요한 도구, 그리고 AI가 하나도 없으면 AI도 나옵니다. 용도와 크기, 계정이 필요한지를 보고 고른 것을 한 번에 설치합니다. 건너뛰어도 되고, 나중에 Tools 페이지나 `shikigami recommend`로 설치할 수 있습니다. 모두 각 제작사에서 직접 받으며, 이미 있는 것은 건드리지 않고, 하나가 실패해도 나머지는 계속합니다. Rex를 설치하면 [Rex의 약관](https://www.superlogical.com/terms)에 동의하는 것입니다. 아직 실제로 설치해 보지 못한 것도 있으니, 안 되면 [알려 주세요](https://github.com/leeguooooo/shikigami/issues).",
  },
};

/** Versions whose notes are in English only, in short. */
export const VERSIONS: Record<string, Partial<Record<string, string>>> = {
  "0.84.1": { zh: `- **会话会知道式神更新了什么。**装了 \`shikigami lark hook install\` 的，开着的 Claude Code 和 Codex 会话更新后能看到这一版改了什么。以前大多看不到。
- **Windows 上能接着关掉的对话。**\`shikigami open\` 会在 Windows 终端开一个新标签，没有它就开 PowerShell 窗口。
- **Windows 上知道你在不在电脑前**，看最近一次按键、鼠标和锁屏。Windows 还是试用版。` },
  "0.84.0": { zh: `- **不再先回「我看下，稍后回你」。**值班答不了时，对方什么都收不到，它把对方要什么告诉你。想在某个聊天里保留这句，跟会话说一声。
- **没有飞书也能用大部分功能。**要你决定的事和故障发到你自己的聊天里，在 Slack 里可以直接回「同意 #1」。日报、自己的休假、谁负责什么也都能用了。
- **Slack 在 App 里就能连**（试用）。代答私聊，选了频道的话，只回 @ 你的消息。
- **钉钉可以逐个接管群**（试用）。「明早九点问小林做完没」在钉钉和 Slack 里都能用。
- **值班命令改成 \`shikigami oncall …\`**，旧写法照样能用。` },
  "0.83.0": { zh: `- **可以用 Homebrew 安装和更新。**一行命令装好命令行和 Mac App，之后自己保持最新，不用输密码。已经在用的什么都不用改，想换就在设置里点一下。
- **App 多了「工具」页。**列出 AI 能用的工具，比如你自己的 Chrome、手机、邮件和笔记。装之前写明从哪儿来、能看到什么，装完写明能不能用、还差哪一步。
- **自动更新的开关现在也管这些工具**，每天一次。` },
  "0.82.0": { zh: `- **休假前写好交接单。**AI 把没办完的事按负责人分好，你看过、点发送才发出去。
- **同事说了哪天休假，它会记下来。**那几天会话不会去问，跟进也往后放。
- **聊天里约的会写进飞书的私人日历**，只有你看得到。改期会跟着改，撞上了会告诉你。
- **只等消息的会话可以自动收起**，省下内存，来了消息在原来的标签里接着打开。默认关着。
- **只装 Mac App 就能开始。**点「开始」，它把剩下的带你走完，新用户先看草稿。` },
  "0.81.0": { zh: `- **设自己的休假。**给自己发一句「我休假到 1 月 5 日，星图的事问顾北辰」，点个 👍 就生效。请示会去找你指定的人，其余的每天十点告诉你一次。
- **回来以后**能看到别人替你定了什么，还没动手的可以改成不同意。
- **同事回一个字母就行。**会话替你问人时，要写清背景、选项和推荐，对方回「A」就够了。
- **只有微信也能用**值班和 Mac App，以后再接飞书也不丢设置。
- **钉钉代答和 Windows 值班**开始试用。` },
};
