// Every word on the site. The keys are the {{…}} of page.html. Facts come from the README and docs: change them there first.
const GH = "https://github.com/leeguooooo/shikigami";
const doc = (name: string) => `${GH}/blob/main/docs/${name}`;

export const zh = {
  lang: "zh-CN", other: "en/", otherLang: "en", otherName: "English", root: "./", path: "",
  title: "式神 Shikigami：用你自己的账号代答飞书和微信",
  description: "你不在时，式神用你自己的飞书和微信账号代答，说话像你，也知道对面是领导还是同事。背后是 Claude Code 或 Codex 会话，随时能接手。MIT 开源，跑在你自己的电脑上。",
  brand: "式神", docs: "文档", docsUrl: `${GH}/blob/main/README.zh-CN.md`, skip: "跳到正文",
  you: "你在", on: "式神在值",
  h1: "随时有事<br>帮你顶一下", lead: "式神是你的 AI 秘书。它用你自己的飞书和微信账号回消息，接着办手上的事，要你定的才来问你。",
  whileH: "你去开会的这一小时", whileNote: "示意",
  whiles: [["小林问登录怎么报 500", "问清了，是连错环境", "回了"], ["阿青说过期时间改成 30 分钟", "代码跟着改完，测试过了", "办了"], ["新版要发到生产", "影响和撤回办法写好了", "等你点头"]],
  copy: "复制", copied: "已复制", installCta: "怎么装", foxLabel: "把纸狐狸重新折一遍",
  preview: "开发预览，MIT 开源。值班代答需要一台不休眠的 Mac。",

  askH2: "要你定的事<br>点一下就过", askP: "离了你办不下去的事，从屏幕顶上展开，不用切窗口。小事点一下，大事看完全文再点一次。",
  askSmall: "上面是网页演示，点了试试。iPhone 上也能点，离开 App 后，灵动岛留着件数，长按能看到是谁在等。iPhone 版还在 TestFlight 内测，没有上架。",
  isle: {
    wait: "{n} 件事等你", more: "另外还有 {n} 件", act: "想做一件事", no: "不同意", yes: "同意", dots: "同意…", back: "返回", agreed: "已同意，会话会接着做", refused: "已告诉会话不要做", done: "都处理完了", again: "再看一遍",
    asks: [
      { from: "对账脚本", ago: "刚刚", text: "把测试环境重启一次，大约 1 分钟，不影响正式环境。" },
      { from: "星图发布", ago: "6 分钟前", text: "把星图 v1.8.2 发到生产。\n会重启两台服务，每台约 10 秒，期间请求会自动重试。\n撤回：切回 v1.8.1，大约 1 分钟。", big: true },
    ],
  },

  voiceH: "读起来<br>就是你写的", voiceP: "没人想收到一段一看就是 AI 写的回复。",
  voiceAsk: "导出是不是又挂了", note: "示意",
  voice: [
    { who: "别的 AI", say: "您好！感谢您的反馈。关于您提到的导出异常，我已了解相关情况，将尽快为您跟进处理，请您耐心等待～" },
    { who: "式神", say: "没挂 是分页那块，还在修" },
  ],

  peopleH: "对领导和对同事<br>不是一种说法", peopleP: "你跟谁是什么关系，它记着。",
  people: [
    { who: "领导", ask: "导出那个现在什么情况？", say: "接口做好了，分页还有个问题在修，修好之前先不上线" },
    { who: "同事", ask: "导出那个现在什么情况", say: "接口好了 分页还没修完，你先别接" },
    { who: "下属", ask: "导出那个我现在能接着做吗？", say: "分页还没修完，先别往下做，免得返工" },
  ],

  memoryH: "你记过的事<br>它也记得", memoryP: "和 use 家族连着：记忆、微信、邮件、浏览器。",
  memorySoon: "你放行过的笔记才会用", memoryAsk: "测试环境的域名是啥来着", memoryFrom: "上周记的", memorySay: "test.example.com 上周换过，旧的别用了",

  coverH: "一句话交出去<br>一句话拿回来", coverP: "在飞书里发给自己就行。点下面几句试试，天色会跟着变。",
  selfChat: "发给自己", demo: "网页演示，不会发出真消息",
  say1: "式神 接管小林", say2: "式神 接管群 登录联调", say3: "式神 状态", say4: "式神 我回来了",
  js: {
    hello: "待命，未开启自动代答", confirm: "要接管「{x}」吗？", yes: "✅ 确认", no: "❌ 取消", cancelled: "已取消，没有改动", covering: "正在代答「{x}」",
    already: "「{x}」已经在代答了", one: "小林", two: "登录联调", status: "正在代答：{x}", idle: "待命，未开启自动代答", back: "全部交还给你，代答已停止", sep: "、",
  },

  nightH: "该问就问<br>不用回就不回", nightP: "登录报 500，还缺请求 ID，它就问一句。对方说连错环境了，它就不再接话。",
  chatName: "小林", chatNote: "用你的账号代答",
  m1: "登录又报 500 了", m2: "把报错那次的 request ID 发我下", m3: "找到了，刚才连错环境了", m4: "无需回复",

  sessionH: "聊天背后是会话<br>随时进去接手", sessionP: "接管的聊天各连着一个 Claude Code 或 Codex 会话。点开就看到它查到哪了，你接着说。",
  sideChat: "飞书", sideSession: "会话", sessionNote: "会话开在 Rex 的标签里。关掉了也能重新打开，接着原来的对话。",
  c1: "登录又报 500 了", c2: "我看下日志",
  s1: "小林：登录又报 500 了", s2: "找到了，token 过期后没有刷新。改法和给小林的草稿写好了，等你看", me: "你", s3: "改法可以。先别回，我自己跟小林说", s4: "好，我只改代码，不发消息",

  wakeH: "同事回了话<br>会话自己醒过来", wakeP: "写代码还用 Claude Code 或 Codex。会话在群里问了人，有人回，它就带着上下文接着做。",
  t1: "去群里问下后端，token 过期时间改了没", t3: "已发到「登录联调」，等回复", t4: "阿青回复了：改成 30 分钟了", t5: "收到，接着改刷新 token 的逻辑",
  termName: "登录改造", ask: "过期时间改了没？",

  holdH: "拿不准就停",
  hold: [
    ["你开口", "你在哪个聊天里说话，它就在哪个聊天让开五分钟，还没发出的草稿会取消。想一直自己聊，点「暂停」。"],
    ["不确定送到没有", "暂停这个聊天，等你来看。"],
    ["发生产、删数据、花钱", "会话先来问你。点 👍 或 👎，答复会叫醒它。"],
    ["想先看看它怎么回", "打开「试写」，只写草稿，不发出去。"],
  ],

  dawnH: "天亮了<br>还给你", dawnP: "发一句「式神 我回来了」，代答全部停下，你会收到一份交接小结。",

  getH: "装到你的电脑上", getP: "一个程序，不带模型。写回复和写代码都交给你已经装好的 AI 工具。",
  unix: "macOS / Linux", win: "Windows x64，在 PowerShell 里运行",
  first: "第一次先试一个聊天",
  steps: [
    "装好以后新开一个 Claude Code 或 Codex 会话，直接说要做什么，比如「现在接管了谁」。",
    `要值班，先在 Mac 上登录好 Lark CLI、OCS 和 Codex，再按<a href="${doc("oncall.zh-CN.md")}">值班说明</a>安装服务。`,
    "给自己发「式神」，选一个测试聊天。请对方发个问题，等它答完，你回一句，它就让开了。",
  ],

  appH: "开关放在菜单栏里", appP: "谁在代答、哪些事等你点头，打开窗口就能看到。Mac App 需要 macOS 13，不装也能值班。",
  appAlt: "Mac App 的总览页：正在接管 6 个对话，3 件事等你决定。图里是编造的数据", appNote: "图里是编造的数据", appShot: "app.zh.webp",

  whereH: "能在哪儿用", whereHead: ["平台", "它能做什么", "在真实账号上试过吗"],
  where: [
    ["飞书", "代答私聊和群，接任务，有人回复时叫醒会话", "试过"],
    ["微信", "代答你挑的聊天，有人回复时叫醒会话。用的是个人微信，账号有被限制的风险", "发送和整群唤醒试过"],
    ["抖音", "在 Mac App 里看新评论、拟回复，你点了才发", "读评论试过，发送没试过"],
    ["邮件", "收到回信时叫醒会话", "只试过读取"],
    ["X", "有人公开回复时叫醒会话，也能收私信", "只试过读公开消息"],
    ["钉钉", "接待办任务，有人回复时叫醒会话", "没试过，等你来验证"],
    ["Slack、Telegram", "有人回复时叫醒会话", "没试过，等你来验证"],
  ],
  whereMore: `<a href="${doc("platforms.zh-CN.md")}">每个平台怎么接</a>`,

  askH: "常见问题",
  faq: [
    ["式神是什么？", "式神（Shikigami）是跑在你自己电脑上的开源程序。你不在时，它用你自己的飞书或微信账号代答。你在聊天里一说话，它就让开五分钟，想一直自己聊就点「暂停」。要查问题、改代码时，由 Claude Code 或 Codex 会话去做，你随时能进去接手。"],
    ["和飞书机器人有什么不同？", "它用你已登录的账号回，不用注册飞书应用，也不用拉机器人进群。同事还是在原来的聊天里找你。"],
    ["它会不会乱说话？", "先由你选代答哪些聊天。不需要回的它可以不回，处理不了、或者无法确认送达时会暂停，等你来看。不放心就先开「试写」，只写草稿不发送。"],
    ["聊天内容会发到哪里？", "式神跑在你的电脑上，没有自己的模型。写回复时，内容会交给你装的 AI 工具，再由它发给它的模型服务商。"],
    ["要花钱吗？", "式神免费，MIT 开源。它用的 Claude Code、Codex 等工具要你自己有账号，费用按那边的规则算。"],
    ["需要什么电脑？", "飞书代答需要一台不休眠、一直联网的 Mac。命令行程序也有 Linux 和 Windows x64 版。"],
    ["用微信代答会被封号吗？", "有被限制的风险。微信没有开放这种用法，先从一个你能随时看着的聊天开始。"],
  ],

  foot: [["GitHub", GH], ["值班说明", doc("oncall.zh-CN.md")], ["配置", doc("configuration.zh-CN.md")], ["版本", `${GH}/releases`], ["隐私政策", "https://shikigami.leeguoo.com/privacy/"], ["参与开发", `${GH}/blob/main/CONTRIBUTING.zh-CN.md`]],
  bye: "消息以你的名义发出去。先从一个聊天开始。",
};

export const en: typeof zh = {
  lang: "en", other: "../", otherLang: "zh-CN", otherName: "中文", root: "../", path: "en/",
  title: "Shikigami: AI that answers Lark and WeChat as you",
  description: "Open source AI that answers Lark (Feishu) and WeChat from your own accounts while you are away. It sounds like you, and you can step into its session any time.",
  brand: "Shikigami", docs: "Docs", docsUrl: `${GH}#readme`, skip: "Skip to content",
  you: "You are here", on: "Shikigami is on call",
  h1: "Step away<br>It covers for you", lead: "Shikigami is your AI secretary. It answers Lark and WeChat from your own accounts, carries on with your work, and asks only when you have to decide.",
  whileH: "While you were in a meeting", whileNote: "Illustration",
  whiles: [["Alex: why does login return 500?", "Asked back. It was the wrong environment", "Answered"], ["Nora: the token now lasts 30 minutes", "Changed the code to match, tests pass", "Done"], ["The new version is ready for production", "Impact and way back are written down", "Needs you"]],
  copy: "Copy", copied: "Copied", installCta: "How to install", foxLabel: "Fold the paper fox again",
  preview: "Developer preview, MIT licensed. Answering chats needs a Mac that stays awake.",

  askH2: "What needs you<br>takes one click", askP: "What cannot go on without you comes down from the top of the screen, whatever window you are in. Small things take one click. For big ones you read it all and say yes twice.",
  askSmall: "This is a demo on the page, try it. You can answer on the iPhone too. After you leave the app, the Dynamic Island keeps the number. Hold it to see who waits. The iPhone app is in TestFlight and not in the App Store yet.",
  isle: {
    wait: "{n} waiting for you", more: "{n} more", act: "wants to do something", no: "Refuse", yes: "Agree", dots: "Agree…", back: "Back", agreed: "Agreed. The session goes on", refused: "The session was told not to", done: "All done", again: "Show it again",
    asks: [
      { from: "Ledger script", ago: "now", text: "Restart the test environment once. It takes about a minute; production is not touched." },
      { from: "Starmap release", ago: "6 min ago", text: "Release Starmap v1.8.2 to production.\nTwo services restart, about 10 seconds each. Requests retry by themselves.\nTo undo: back to v1.8.1, about 1 minute.", big: true },
    ],
  },

  voiceH: "It reads<br>as if you wrote it", voiceP: "Nobody wants a reply that is obviously AI.",
  voiceAsk: "is the export down again", note: "Illustration",
  voice: [
    { who: "Any AI", say: "Hello! Thank you for reaching out. I understand your concern regarding the export and will look into it as soon as possible. I appreciate your patience!" },
    { who: "Shikigami", say: "not down, it's the paging. still on it" },
  ],

  peopleH: "Your boss and your peer<br>get different words", peopleP: "It remembers what people are to you.",
  people: [
    { who: "Boss", ask: "Where are we with the export?", say: "The API is done. One paging bug is still being fixed, and we hold the release until then." },
    { who: "Colleague", ask: "where are we with the export", say: "api's done, paging isn't. don't hook it up yet" },
    { who: "Report", ask: "Can I carry on with the export?", say: "Paging isn't fixed yet. Hold off for now so you don't do it twice" },
  ],

  memoryH: "What you noted<br>it remembers", memoryP: "Tied into the use family: memory, WeChat, mail, browser.",
  memorySoon: "Only notes you release", memoryAsk: "what was the domain of the test environment", memoryFrom: "noted last week", memorySay: "test.example.com, it changed last week. don't use the old one",

  coverH: "One line hands over<br>One line takes back", coverP: "Send it to yourself in Lark. Try the lines below and watch the sky.",
  selfChat: "Message to yourself", demo: "A demo on this page. Nothing is sent",
  say1: "Shikigami cover Alex", say2: "Shikigami cover group Login QA", say3: "Shikigami status", say4: "Shikigami take back",
  js: {
    hello: "Standby, automatic coverage off", confirm: "Cover “{x}”?", yes: "✅ Confirm", no: "❌ Cancel", cancelled: "Cancelled, nothing changed", covering: "Now answering “{x}”",
    already: "“{x}” is covered already", one: "Alex", two: "Login QA", status: "Now answering: {x}", idle: "Standby, automatic coverage off", back: "Everything is back with you. Replies have stopped", sep: ", ",
  },

  nightH: "Asks when it must<br>Silent when it can be", nightP: "Login returns 500 and the request ID is missing, so it asks. Then Alex finds the wrong environment, and it says nothing more.",
  chatName: "Alex", chatNote: "Answered from your account",
  m1: "Login is returning 500 again", m2: "Can you send the request ID?", m3: "Found it, wrong environment", m4: "No reply needed",

  sessionH: "Behind the chat, a session<br>Step in any time", sessionP: "Each chat it covers has a Claude Code or Codex session. Open it, see how far it got, and carry on from there.",
  sideChat: "Lark", sideSession: "Session", sessionNote: "Sessions open in Rex tabs. A closed one opens again with the same conversation.",
  c1: "login gives a 500 again", c2: "checking the logs",
  s1: "Alex: login gives a 500 again", s2: "Found it: the token is not refreshed after it expires. The fix and a draft for Alex are ready for you", me: "You", s3: "The fix is fine. Don't answer Alex, I'll do it myself", s4: "OK, I'll only change the code and send nothing",

  wakeH: "A colleague answers<br>The session wakes up", wakeP: "You still code in Claude Code or Codex. When a session has asked somebody in a group, the answer wakes it and it carries on with its context.",
  t1: "Ask backend in the group whether the token lifetime changed", t3: "Sent to “Login QA”, waiting for an answer", t4: "Nora answered: it is 30 minutes now", t5: "Got it, back to the token refresh",
  termName: "login rework", ask: "Did the lifetime change?",

  holdH: "When unsure, it stops",
  hold: [
    ["You speak up", "Write in a chat and it keeps quiet there for five minutes. A draft that was not sent is cancelled. Press Pause to keep the chat to yourself."],
    ["Not sure it arrived", "It pauses that chat until you look."],
    ["Production, deletions, spending", "The session asks you first. Tap 👍 or 👎 and the answer wakes it."],
    ["You want to see its replies first", "Turn on Trial. It writes drafts and sends none."],
  ],

  dawnH: "Morning<br>All yours again", dawnP: "Send “Shikigami take back”. Every reply stops and you get a handoff report.",

  getH: "Put it on your computer", getP: "One program, and it brings no model. Replies and code are written by the AI tools you already have.",
  unix: "macOS / Linux", win: "Windows x64, in PowerShell",
  first: "Try one chat first",
  steps: [
    "Open a new Claude Code or Codex session and say what you need, for example “who is covered right now?”.",
    `To have chats answered, sign in to Lark CLI, OCS and Codex on a Mac, then install the service with the <a href="${doc("oncall.md")}">on-call guide</a>.`,
    "Send yourself “Shikigami” and pick a test chat. Have somebody ask a question, let it answer, then write one line and it steps aside.",
  ],

  appH: "The switches sit in your menu bar", appP: "Open the window to see who is covered and what waits for your word. The Mac app needs macOS 13. On-call works without it too.",
  appAlt: "Overview page of the Mac app: covering 6 chats, 3 things waiting for a decision. The data is made up", appNote: "The data shown is made up", appShot: "app.en.webp",

  whereH: "Where it works", whereHead: ["Platform", "What it does there", "Tried on a real account?"],
  where: [
    ["Lark / Feishu", "Answers direct chats and groups, takes tasks, wakes a session on a reply", "Yes"],
    ["WeChat", "Answers the chats you pick, wakes a session on a reply. It uses your personal account, which WeChat may restrict", "Sending and chat-wide wakes"],
    ["Douyin", "Shows new comments in the Mac app with a drafted reply. Sends when you tap", "Reading comments yes, sending no"],
    ["Mail", "Wakes a session when an answer arrives", "Reading only"],
    ["X", "Wakes a session on a public reply, receives private messages", "Public reads only"],
    ["DingTalk", "Takes todos as tasks, wakes a session on a reply", "Not yet. Yours could be the first"],
    ["Slack, Telegram", "Wakes a session on a reply", "Not yet. Yours could be the first"],
  ],
  whereMore: `<a href="${doc("platforms.md")}">How to connect each platform</a>`,

  askH: "Questions",
  faq: [
    ["What is Shikigami?", "Shikigami is an open source program that runs on your own computer. While you are away, it answers Lark (Feishu) or WeChat from your own account. Write in a chat and it keeps quiet there for five minutes, or press Pause to keep the chat to yourself. When something has to be looked up or fixed, a Claude Code or Codex session does it, and you can step into that session at any time."],
    ["How is it different from a Lark bot?", "It answers from the account you are signed in to. There is no Lark app to register and no bot to add to a group. People write to you where they always did."],
    ["Can it say something wrong?", "You choose which chats it covers. It may leave a message unanswered, and it pauses when it cannot handle one or cannot tell whether a reply arrived. To be careful, start with Trial: it writes drafts and sends nothing."],
    ["Where do my messages go?", "Shikigami runs on your computer and has no model of its own. To write a reply, it hands the text to the AI tool you installed, which sends it to its model provider."],
    ["What does it cost?", "Shikigami is free and MIT licensed. Claude Code, Codex and other tools it uses need your own account, at their prices."],
    ["Which computer do I need?", "Answering Lark needs a Mac that stays awake and online. The command line program also runs on Linux and Windows x64."],
    ["Can WeChat restrict my account?", "Yes, that can happen. WeChat does not offer this kind of use. Start with one chat you can keep an eye on."],
  ],

  foot: [["GitHub", GH], ["On-call guide", doc("oncall.md")], ["Configuration", doc("configuration.md")], ["Releases", `${GH}/releases`], ["Privacy", "https://shikigami.leeguoo.com/en/privacy/"], ["Contributing", `${GH}/blob/main/CONTRIBUTING.md`]],
  bye: "Messages go out under your name. Start with one chat.",
};
