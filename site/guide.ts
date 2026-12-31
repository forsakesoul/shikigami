// Pages that each answer one question somebody types into a search. Facts come from the README and docs/: change them there first.
// A page is added only for a question that nobody answers well yet, and never two for the same one.
import type { PAGES } from "../stats/site.ts";
import { PLAIN } from "./privacy.ts";
import { doc } from "./words.ts";

export interface Guide {
  /** The address, and the name in the count. */
  slug: Exclude<(typeof PAGES)[number], "home">;
  title: string; h1: string; description: string; home: string;
  /** The answer itself, in two sentences. */
  answer: string;
  /** The app's own view, from site/shots.sh: its width and height, and those for a phone. */
  picture: { name: string; size: [number, number]; phone: [number, number]; alt: string; note: string };
  parts: [string, string][];
  faqH: string; faq: [string, string][];
  get: { h: string; p: string; more: string };
}
/** The same on every page of a language. */
const same = {
  zh: { mac: "下载 Mac 版", or: "也可以在终端运行：", copy: "复制", copied: "复制好了", colon: "：" },
  en: { mac: "Download for Mac", or: "Or run this in a terminal:", copy: "Copy", copied: "Copied", colon: ": " },
};
const list = (tag: "ul" | "ol", items: string[]) => `<${tag}>${items.map((x) => `<li>${x}</li>`).join("")}</${tag}>`;
const table = (head: string[], rows: string[][]) => `<div class="wide"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(([a, ...rest]) => `<tr><th scope="row">${a}</th>${rest.map((x, i) => `<td data-is="${head[i + 1]}">${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

export const guidesZh: Guide[] = [{
  slug: "group-questions",
  title: "群里总问重复的问题，怎么让 AI 先答，拿不准再叫你",
  h1: "群里总问重复的问题，怎么让 AI 先答",
  description: "把常见问题写成一份资料，让 AI 照着写草稿，你点了才发到群里。Telegram、飞书和 Slack 群分别怎么设，哪些问题它不会自己答，什么情况别用它。",
  home: "回首页",
  answer: "把常见问题和答案写成一份文档，让 AI 照着写回复，先给你看，你点了才发。看几天觉得稳了，再让常见的那几种直接发，退款、账号这类一直留给你。",
  picture: { name: "front", size: [587, 440], phone: [387, 440], alt: "群前台页：阿木问打开大文件就退出，下面有写好的草稿和「发送」；晚风问能不能退款，写着「要你自己来答，没有写草稿」", note: "App 的真实界面，人和问题是编的。第一条照文档写好了草稿，第二条问退款，留给你答。" },
  parts: [
    ["看你的群在哪个软件", "<p>下面说的是用式神来做。它是跑在你自己电脑上的开源程序，回复由你已经装好的 Claude Code 或 Codex 来写。</p>" + table(["群", "谁来答", "什么时候答", "现在的状态"], [
      ["Telegram 用户群", "你自己建的机器人，叫「群前台」", "有人 @ 它或者回复它", "试用，还没有用真实的群试过"],
      ["飞书工作群", "你自己的账号", "有人找你，或者没人答而它答得上", "真实账号上用过"],
      ["Slack 频道", "你自己的账号", "有人 @ 你，回在那条消息的话题串里", "试用，还没有用真实账号跑过"],
    ])],
    ["Telegram 群：五步", list("ol", [
      "<b>写资料。</b>把问得最多的问题和答案写成 <code>.md</code> 或 <code>.txt</code>，最多 5 个文件，每个 100 KB 以内。里面写的都可能被说给群里的人听，内部备注别放进来。产品有公开的 GitHub 仓库，也可以填上，它会查 README 和 <code>docs</code>。",
      "<b>建机器人。</b>在 Mac App 的「设置 &gt; 连接」里，点「Telegram 群机器人」旁边的「连接」。到 BotFather 发 <code>/newbot</code>，复制 token，窗口会自动填好。",
      "<b>拉进群。</b>把机器人设成管理员，不然收不到 @ 它的消息。管理权限它用不上，可以全部关掉。",
      "<b>先在群里说清楚。</b>置顶一条，写明是 AI 协助回答、内容会交给哪家 AI。Telegram 的条款要求相关的人同意。",
      "<b>先一条条看。</b>默认每份草稿都等你点「发送」，可以改了再发，也可以点「不用回」。",
    ])],
    ["什么时候可以放手让它直接发", "<p>页面上有三档，只有你本人能改：</p>" + list("ul", [
      "<b>先给我看</b>：每条都等你点，刚开始用这一档。",
      "<b>常见的直接回</b>：答案全部出自你的资料或仓库文档才直接发，其他的等你点。",
      "<b>都直接回</b>：写好就发。",
    ]) + "<p>「是不是全部出自资料」由 AI 自己判断，程序只核对它引用的来源在不在。所以先看几天草稿，再换到第二档。发错了，48 小时内能在页面上撤回。</p>"],
    ["哪些问题一直等你", "<p>不管选哪一档，提到退款、付费、激活码、账号或封禁的，都要你点才发。这是按关键词拦的，会多拦一些。</p><p>草稿里有来路不明的链接或者替你许的诺，会直接作废。有人问是不是 AI，机器人照实说是。</p>"],
    ["飞书和 Slack 群怎么设", `<p>这两种用的是你自己的账号，不用拉机器人。在 App 的「对话」里选中那个群，确认接管。刚连上时只写草稿，你看过、点了「直接替我回」才会发。它替你说话，所以更适合你本来就在里面答问题的群。</p><p>这两种不能像 Telegram 那样传资料文件，主要看聊天里说过什么来答。飞书群想让它用固定的答案，可以<a href="${doc("oncall.zh-CN.md")}#用你记过的笔记回答">放行你记过的笔记</a>。答不了的留给你。</p><p>想每条都先看，把那个群的「怎么回」设成「谨慎」。Slack 频道还要先给应用<a href="${doc("platforms.zh-CN.md")}#slack">加权限</a>。</p>`],
    ["什么情况别用它", list("ul", [
      "几个人轮流值班、要派单、要看响应时间。式神是一个人用的，没有工单和坐席。",
      "飞书里要一个全公司都能问的机器人。<a href=\"https://www.feishu.cn/paid/ai-customer-service\">飞书自己的 AI 智能客服</a>更合适。",
      "电脑晚上要关。式神跑在你的电脑上，关机、睡眠或断网时不回。Telegram 只保留 24 小时的消息，离线超过一天，更早的就丢了。",
      "问得特别密。群前台每人每小时最多写 5 份草稿，每群每小时 30 份，默认每天 100 份。",
    ])],
  ],
  faqH: "常见问题",
  faq: [
    ["群里的聊天都会交给 AI 么？", "Telegram 群前台只把 @ 机器人、回复它和发给它的命令交给 AI，其他消息收到就丢掉，不保存。交给的是你自己选的 Claude Code 或 Codex。"],
    ["资料里没有答案，它会编一个么？", "有可能写错，所以默认等你点。选了「常见的直接回」，AI 认为答案不全出自资料的，也会留给你。"],
    ["别人问过的问题，要再写一遍答案么？", "不用。同样的问题你点过发送的那个答案，它下次写草稿时能看到。用到以前答案的草稿默认也等你点。"],
    ["有人报故障怎么办？", "填了 GitHub 仓库以后，对方说清楚做了什么、出了什么问题，它会先查有没有重复的，再整理成一条 issue 等你点。"],
    ["要花多少钱？", "式神免费，MIT 开源。写回复用的是你自己 Claude Code 或 Codex 账号里的额度。"],
  ],
  get: { h: "先拿一个测试群试", p: "要先装好并登录 Claude Code 或 Codex。群前台在 Mac App 里设最方便。", more: `<a href="${doc("platforms.zh-CN.md")}#群机器人群前台">群前台的完整说明</a>` },
}, {
  slug: "customers-when-away",
  title: "客户随时会来，人不在怎么让 AI 先接，回来了又不抢话",
  h1: "人不在时让 AI 先接客户，回来了不抢话",
  description: "离开时让 AI 用你自己的账号先接客户，价格和退款留着等你。你一开口它就停，五分钟没再说话才接着回。怎么设、它会漏什么、什么情况别用。",
  home: "回首页",
  answer: "让 AI 用你自己的账号回答得上的问题，价格、退款这类要你答应的留着等你。你回来在聊天里说一句话它就停，从你最后一句算起，过五分钟才接着回。",
  picture: { name: "talks", size: [587, 260], phone: [480, 260], alt: "对话页：林晚和陈木写着「回了」；周小满写着「你刚说过话」和几点继续自动回，旁边有「恢复」；许岚写着「等你：想问能不能便宜 200」", note: "App 的真实界面，客户是编的。周小满那行，本人刚说过话，AI 停下了；许岚问价格，等你来答。" },
  parts: [
    ["你不在的时候，它怎么接", "<p>下面用的是式神，跑在你自己电脑上的开源程序。它用你的账号回，客户看到的还是你。</p>" + table(["客户发来", "它怎么做"], [
      ["聊天里说过的、查得到的", "直接回。刚连上时只写草稿"],
      ["能不能便宜，要你答应的", "不回，告诉你对方要什么"],
      ["图片", "不回，告诉你"],
      ["认真问是不是 AI 在回", "不否认，留给你自己答"],
    ]) + `<p>留给你的那些，你答之前客户收不到任何回复。想先应一声「晚点回」，可以<a href="${doc("oncall.zh-CN.md")}#拿不准的时候">给那个聊天单独设</a>。夜里 23 点到早上 8 点先不吵你，早上再告诉你。</p>`],
    ["怎么设", list("ol", [
      `<b>连上客户在的软件。</b>在 Mac App 的「设置 &gt; 连接」里点「连接」。飞书在真实账号上用过，Telegram 和 Slack 还没有。客户和你不在同一家公司的飞书里，<a href="${doc("oncall.zh-CN.md")}">要多装一个工具</a>。`,
      "<b>只接管几位客户。</b>在「对话」里一个个选，别一上来就接管整个软件。",
      "<b>看几天草稿。</b>刚连上时什么都不发。你半小时内自己回的话，会和它的草稿排在一起，好对比。",
      "<b>觉得行了再放手。</b>点「直接替我回」。它只回这之后的新消息。",
      "<b>重要的客户单独设。</b>把那个聊天的「怎么回」设成「谨慎」，每条都等你点了才发。",
    ])],
    ["你回来了，怎么不抢话", list("ul", [
      "你在聊天里一说话它就停，没发出的草稿取消。列表上写着几点继续。",
      "五分钟从你最后一句算起。这期间客户又说的话，到时它接着处理。",
      "想一直自己聊，把这个聊天关掉。你不打开，AI 就进不来。",
      "全部收回：用飞书的，给自己发一句「式神 我回来了」，会收到一份交接小结。",
      "已经在发送路上的那条，可能还是会出去。",
    ])],
    ["什么情况别用它", list("ul", [
      "几个人一起接客户。式神只替你一个人回，不会派单，也不知道同事答过什么。",
      "答应过客户几分钟内必回。电脑睡眠或断网时它不回，一个聊天默认一小时最多发 10 条。",
      "客户问的多半是价格、退款和赔付。这些都要你来答，省不了多少事。",
      "客户主要在微信上。看<a href=\"/guide/wechat-customer-service/\">私域客服怎么用 AI</a>。",
      "Telegram 的条款限制 AI 使用它的数据，账号有被限制的风险，重要的号先别接。",
    ])],
  ],
  faqH: "常见问题",
  faq: [
    ["客户会知道是 AI 回的么？", "默认不标，可以全部标，也可以按人、按群标。对方认真问，它不否认，留给你自己答。"],
    ["五分钟太短，能一直停着么？", "能，把这个聊天关掉。关掉以后只有你自己能打开。"],
    ["接管之前客户发的消息，它会补回么？", "值班不会，只回接管之后的新消息。「全部暂停」期间收到的，恢复后也不补回。"],
    ["人在外面，手机上能管么？", "能。手机 App 上能看谁在等、暂停和恢复，也能让 AI 写好草稿，你改了再发。Mac 要开着、联着网。"],
  ],
  get: { h: "先接一位熟客试", p: "要先装好并登录 Claude Code 或 Codex。挑一位你随时看得到聊天的，只写草稿用几天。", more: `<a href="${doc("oncall.zh-CN.md")}">接管和让开的完整说明</a>` },
}, {
  slug: "wechat-customer-service",
  title: "私域客服怎么用 AI，又不把微信号搭进去",
  h1: "私域客服怎么用 AI，又不把微信号搭进去",
  description: "个人微信不要拿来做 AI 客服，微信的规范不许第三方软件自动操作。客户在微信里该用微信客服的官方接口，附规范原文和一张什么情况选什么的表。",
  home: "回首页",
  answer: "个人微信不要拿来做客服，微信的规范不许用第三方软件自动操作账号。客户在微信里，就用腾讯的「微信客服」，它有官方接口，可以让 AI 先答，再转给人。",
  picture: { name: "drafts", size: [587, 420], phone: [387, 480], alt: "等你回的列表，都是飞书私聊：林晚问发票在哪开，陈木问说明书在哪下载，两条都有写好的草稿和「发送」；周小满问能不能便宜 200，没有草稿", note: "式神的真实界面，客户是编的，都在飞书里。草稿你点了「发送」才发。" },
  parts: [
    ["微信是怎么规定的", "<p><a href=\"https://weixin.qq.com/agreement/personal_account?lang=zh_CN\">《微信个人账号使用规范》</a>（2026 年 10 月 15 日生效）1.2.6 条列为违规的有：</p><blockquote>通过非腾讯开发、授权的第三方软件、插件、外挂、系统等，注册、登录、使用微信软件及服务或进行自动化操作，对微信软件及其组件、模块、界面、数据等进行访问、读取或控制</blockquote><p>2026 年 12 月 3 日，微信安全中心又发了公告。<a href=\"https://www.ithome.com/1/036/601.htm\">据 IT之家报道</a>，自动回复和账号多开都被列为典型违规，账号按违规程度分级处置。公告原文我们没有找到，以微信官方为准。</p><p>回得慢一点、模拟真人打字、换一台手机，都没有改变这一条。</p>"],
    ["什么情况选什么", table(["客户在哪", "选什么", "用式神么"], [
      ["个人微信好友", "自己回，不接自动回复。咨询多了，把人引到微信客服", "不要用"],
      ["公众号、小程序、视频号、网页", "微信客服", "用不上"],
      ["企业微信加的客户和客户群", "企业微信自带的功能，要接 AI 就走微信客服的接口", "用不上，读不到客户和外部群的消息"],
      ["飞书、Telegram、Slack，人少，都是你本人回", "AI 先写草稿，你点了再发", "可以试"],
      ["几个人轮班，要派单和统计", "专门的客服系统", "用不上"],
    ])],
    ["微信客服怎么接 AI", "<p>下面照企业微信的开发文档写，要会开发，或者找服务商。</p>" + list("ol", [
      "在企业微信管理后台打开「微信客服」的 API，选好能调用接口的自建应用，再指定<a href=\"https://developer.work.weixin.qq.com/document/path/94638\">哪个客服账号交给接口管</a>。交出去以后，原来设的接待规则暂时不生效。",
      "客户来问，会话先设成「由智能助手接待」，用接口回复。",
      "答不了的，<a href=\"https://developer.work.weixin.qq.com/document/path/94669\">转进待接入池，或者指定一位接待人员</a>。转给人以后，会话是「由人工接待」。",
      "把客服链接放到公众号、小程序、视频号或网页上，客户点开就能问。",
    ]) + "<p>要留意<a href=\"https://developer.work.weixin.qq.com/document/path/94677\">发送的限制</a>：客户发来消息后的 48 小时内才能回，最多 5 条，客户再说话才能继续发。</p><p>不会开发也能用微信客服，只是由人来回。</p>"],
    ["式神适合哪种", "<p>客户在飞书、Telegram 或 Slack 上，人不多，一直是你本人在回。AI 把草稿写好，你看过点「发送」。Telegram 和 Slack 是试用，还没有用真实账号跑过。</p><p>没有工单、坐席和满意度统计，也不替一个团队接待。需要这些，就别用式神。</p>"],
  ],
  faqH: "常见问题",
  faq: [
    ["只让 AI 写草稿、自己手动发，个人微信就没事了么？", "不一定。规范管的不只是发送，第三方软件读取微信的数据也算。你自己把问题打给 AI、再自己打字回，才没有别的软件碰微信。"],
    ["客户都已经在个人微信里了，怎么办？", "不用一次搬完。老客户照旧自己回，新来的咨询放微信客服的链接。"],
    ["有的工具说能防封，能信么？", "不要拿在用的号去试。规范看的是有没有用第三方软件操作微信，工具自己说安全不算数。"],
    ["企业微信的员工号能让式神自动回客户么？", "不能。企业微信的客户消息和外部群，式神都不支持。"],
  ],
  get: { h: "客户在飞书、Telegram 或 Slack 上，可以试试", p: "要先装好并登录 Claude Code 或 Codex。刚连上时只写草稿，什么都不发。", more: '<a href="/guide/customers-when-away/">人不在时怎么先接客户</a>' },
}];

export const guidesEn: Guide[] = [{
  slug: "group-questions",
  title: "Let an AI answer repeated group questions, and ask you when unsure",
  h1: "Let an AI answer the questions your group keeps asking",
  description: "Put the common answers in one document, let an AI draft from it, and send only what you approve. How to set it up for Telegram, Lark and Slack, what it leaves to you, and when not to use it.",
  home: "Home",
  answer: "Write the common questions and answers into a document and let an AI draft replies from it, which go out only when you press Send. After a few good days, let the common ones go out by themselves, and keep refunds and accounts for yourself.",
  picture: { name: "front", size: [587, 440], phone: [387, 440], alt: "The group front desk: Owen says it closes with a large file, with a draft and a Send button below. June asks for her money back, and it says only you can answer this, so there is no draft", note: "The app's real screen with made-up people. The first has a draft from the documents. The second asks for a refund, so it waits for you." },
  parts: [
    ["Which app is your group in?", "<p>This uses Shikigami, an open source program on your own computer. Claude Code or Codex, which you already have, writes the replies.</p>" + table(["Group", "Who answers", "When", "How far it is"], [
      ["Telegram user group", "A bot of your own, the “group front desk”", "Somebody mentions the bot or replies to it", "Trial, not used in a real group yet"],
      ["Lark (Feishu) work group", "Your own account", "Somebody asks you, or nobody answers and it can", "Used on a real account"],
      ["Slack channel", "Your own account", "Somebody mentions you; it answers in that thread", "Trial, not used on a real account yet"],
    ])],
    ["Telegram, in five steps", list("ol", [
      "<b>Write the material.</b> Put the most common questions and answers into <code>.md</code> or <code>.txt</code> files: at most 5, up to 100 KB each. Anything in them may be told to the group, so keep internal notes out. You can also name a public GitHub repository, and it looks in the README and <code>docs</code>.",
      "<b>Make the bot.</b> In the Mac app, under Settings &gt; Connections, press Connect at Telegram group bot. Send <code>/newbot</code> to BotFather and copy the token. The window fills it in.",
      "<b>Add it to the group.</b> Make the bot an admin, or it does not get messages that mention it. It needs none of the admin rights, so you can switch them all off.",
      "<b>Tell the group first.</b> Pin a note that an AI helps to answer, and which AI provider gets what people write to the bot. Telegram's terms want the people concerned to agree.",
      "<b>Read each draft.</b> By default every one waits for Send. You can change it first, or press No reply.",
    ])],
    ["When can it send by itself?", "<p>There are three levels, and only you can change them:</p>" + list("ul", [
      "<b>Show me first</b>: every reply waits for you. Begin here.",
      "<b>Send common answers</b>: a reply goes out only if all of it comes from your material or the repository's documents.",
      "<b>Send everything</b>: a reply goes out once it is written.",
    ]) + "<p>Whether all of it comes from your material is the AI's own judgement. The program only checks that the sources it names exist, so read drafts for a few days before you change the level. You can take a reply back on the page for 48 hours.</p>"],
    ["What always waits for you", "<p>At every level, anything about refunds, payment, activation codes, accounts or bans waits for your click. This goes by keywords and holds back too much rather than too little.</p><p>A draft with a link of unknown origin, or with a promise in your name, is thrown away. Asked whether it is an AI, the bot says yes.</p>"],
    ["Lark and Slack groups", `<p>These use your own account, so there is no bot to add. Pick the group under Chats in the app and confirm. At first it only writes drafts, and nothing is sent until you choose Answer for me. It speaks as you, so it suits groups where you answer questions already.</p><p>You cannot add files here as you can for Telegram. It goes mostly by what was said in the chat. For fixed answers in Lark, <a href="${doc("oncall.md")}">release a note of yours</a> for that group. What it cannot answer is left to you.</p><p>To see every reply first, set How to reply to Careful for that group. A Slack channel also needs <a href="${doc("platforms.md")}#slack">more permissions for the Slack app</a>.</p>`],
    ["When not to use it", list("ul", [
      "Several people share the work, with tickets and response times. Shikigami is for one person and has neither.",
      "The whole company should be able to ask a bot in Lark. <a href=\"https://www.feishu.cn/paid/ai-customer-service\">Feishu's own AI customer service</a> (page in Chinese) fits better.",
      "Your computer is off at night. Nothing is answered while it is off, asleep or offline. Telegram keeps messages for 24 hours only, so older ones are lost.",
      "The group asks a lot. The front desk writes at most 5 drafts an hour for one person, 30 an hour for a group and, unless you change it, 100 a day.",
    ])],
  ],
  faqH: "Questions",
  faq: [
    ["Does the AI get everything said in the group?", "On Telegram it gets only messages that mention the bot, reply to it or are a command for it. The others are dropped at once and not kept. They go to the AI you chose, Claude Code or Codex."],
    ["What if the answer is not in my material?", "It can get things wrong, which is why drafts wait for you by default. With Send common answers, a reply that the AI does not find wholly in your material waits too."],
    ["Do I have to write the same answer again?", "No. It sees the answer you sent when somebody else asked the same. A draft that uses an earlier answer waits for your click by default."],
    ["What about bug reports?", "Once you set a GitHub repository and somebody says what they did and what went wrong, it looks for duplicates and writes up an issue for you to approve."],
    ["What does it cost?", "Shikigami is free and open source under the MIT license. The replies use the allowance of your own Claude Code or Codex account."],
  ],
  get: { h: "Try it in a test group", p: "You need Claude Code or Codex, installed and signed in. The front desk is easiest to set up in the Mac app.", more: `<a href="${doc("platforms.md")}#group-bot-group-front-desk">All about the group front desk</a>` },
}, {
  slug: "customers-when-away",
  title: "Let an AI answer customers while you are away, and stop when you reply",
  h1: "An AI that answers customers while you are away, and stops when you reply",
  description: "Let an AI answer customers from your own account while you are out, and keep prices and refunds for you. It stops when you write and goes on after five quiet minutes. Setup, limits and when not to use it.",
  home: "Home",
  answer: "Let an AI answer what it can from your own account, and leave prices, refunds and anything you must agree to for you. When you are back and write in the chat it stops, and goes on only five minutes after your last message.",
  picture: { name: "talks", size: [587, 260], phone: [480, 260], alt: "The Chats page: Nora Ellis and Tom Reed are marked Answered. Marcus Hale says you wrote there and when it goes on, with a Resume button. Iris Wood says Needs you: asks for 20 off", note: "The app's real screen with made-up customers. You just wrote to Marcus Hale, so the AI stopped there. Iris Wood asks about the price, which waits for you." },
  parts: [
    ["What it does while you are out", "<p>This uses Shikigami, an open source program on your own computer. It answers from your account, so customers still see you.</p>" + table(["The customer sends", "What it does"], [
      ["Something said in the chat before, or that can be looked up", "Answers. At first it only writes a draft"],
      ["A request for a discount, or anything you must agree to", "Does not answer, and tells you what they want"],
      ["A picture", "Does not answer, and tells you"],
      ["A serious question whether this is an AI", "Does not deny it, and leaves the answer to you"],
    ]) + `<p>Until you answer those, the customer hears nothing. If you want a short “I will get back to you” first, <a href="${doc("oncall.md")}">set it for that chat</a>. From 11 at night to 8 in the morning such questions wait, and you get them in the morning.</p>`],
    ["How to set it up", list("ol", [
      `<b>Connect the app your customers use.</b> In the Mac app, press Connect under Settings &gt; Connections. Lark has been used on a real account, Telegram and Slack have not. For customers outside your own company in Lark <a href="${doc("oncall.md")}">you need one more tool</a>.`,
      "<b>Cover a few customers only.</b> Pick them one by one under Chats, not the whole app at once.",
      "<b>Read drafts for some days.</b> Nothing is sent at first. What you write yourself within half an hour stands beside its draft, so you can compare.",
      "<b>Let go when you like them.</b> Choose Answer for me. It answers only new messages from then on.",
      "<b>Keep important customers apart.</b> Set How to reply to Careful for that chat, and every reply waits for you.",
    ])],
    ["When you are back", list("ul", [
      "Write in the chat and it stops there. Drafts not sent yet are cancelled, and the list says when it goes on.",
      "The five minutes count from your last message. What the customer says meanwhile is dealt with after that.",
      "To keep a chat to yourself, switch it off. No AI gets in until you switch it on again.",
      "To take everything back in Lark, send yourself a line that you are back, and you get a short handover. In the app, press Pause.",
      "A message that is already on its way may still arrive.",
    ])],
    ["When not to use it", list("ul", [
      "Several people answer customers together. Shikigami answers for you alone. It hands out no work and does not know what a colleague said.",
      "You promised a reply within minutes. It is silent while the computer sleeps or is offline, and sends at most 10 messages an hour in one chat unless you change that.",
      "Most questions are about prices, refunds or claims. All of those wait for you, so little is saved.",
      "Your customers are on WeChat. It bans automatic replies on personal accounts.",
      "You cannot risk your Telegram account. Telegram's terms limit what AI may do with its data, and accounts can be restricted.",
    ])],
  ],
  faqH: "Questions",
  faq: [
    ["Will customers know that an AI wrote it?", "Replies carry no mark by default. You can mark all of them, or choose per person and per group. If somebody seriously asks, it does not deny it and leaves the answer to you."],
    ["Can it stay quiet for longer than five minutes?", "Yes. Switch the chat off, and only you can switch it on again."],
    ["Does it answer messages from before I covered the chat?", "No, only new ones. Messages that arrive while everything is paused are not answered later either."],
    ["Can I manage it from my phone?", "Yes. The phone app shows who waits, pauses and resumes, and has the AI write a draft that you change and send. The Mac has to be on and online."],
  ],
  get: { h: "Start with one customer you know well", p: "You need Claude Code or Codex, installed and signed in. Take a chat you can always look at, and use drafts only for some days.", more: `<a href="${doc("oncall.md")}">All about covering chats and stepping aside</a>` },
}];

const plain = (s: string) => s.replace(/<[^>]+>/g, "");
export const guidePage = (g: Guide, lang: string, brand: string, base: string, path: string, tongues: string, alternates: string): string => {
  const url = `${base}${path}guide/${g.slug}/`, code = lang.slice(0, 2) as keyof typeof same, t = same[code], image = `assets/${g.picture.name}.${code}`;
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: brand, item: base + path }, { "@type": "ListItem", position: 2, name: g.h1, item: url }] },
    { "@type": "FAQPage", inLanguage: lang, url, mainEntity: g.faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text: plain(text) } })) },
  ] };
  return `<!doctype html>
<html lang="${lang}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${g.title} · ${brand}</title>
<meta name="description" content="${g.description}">
<link rel="canonical" href="${url}">
${alternates}
<meta property="og:type" content="article"><meta property="og:title" content="${g.title}"><meta property="og:description" content="${g.description}"><meta property="og:url" content="${url}"><meta property="og:image" content="${base}assets/og.${code}.jpg">
<script type="application/ld+json">${JSON.stringify(ld).replaceAll("</", "<\\/")}</script>
<style>
${PLAIN}
.answer{font-size:1.15rem;margin:1rem 0 1.5rem}ol{padding-left:1.4em;margin:0}h3{font-size:1rem;margin:1.25rem 0 .25rem}h3+p{margin:0}
figure{margin:1.5rem 0}figure img{display:block;width:100%;height:auto;border-radius:12px;border:1px solid #8884}figcaption{font-size:15px;opacity:.75;margin-top:.5rem}
blockquote{margin:1rem 0;padding:.1rem 0 .1rem 1rem;border-left:3px solid #8888}.wide{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:34rem;font-size:15px;line-height:1.5}th,td{text-align:left;vertical-align:top;padding:.6rem .75rem .6rem 0;border-top:1px solid #8886}thead th{border-top:0;opacity:.75;font-weight:400}
@media(max-width:600px){table{min-width:0}thead{display:none}tr,tbody th,td{display:block}tr{border-top:1px solid #8886;padding:.6rem 0}tbody th,td{border:0;padding:.1rem 0}td::before{content:attr(data-is) "${t.colon}";opacity:.75}}
.get{display:inline-block;margin:.25rem 0;padding:.6rem 1.25rem;border-radius:8px;background:var(--text);color:var(--bg);text-decoration:none;font-weight:600}.cmd{display:flex;gap:.5rem;align-items:stretch}pre{flex:1;min-width:0;overflow-x:auto;margin:0;padding:.75rem 1rem;background:#8882;border-radius:8px}button{font:inherit;font-size:15px;padding:0 1rem;border:1px solid #8888;border-radius:8px;background:none;color:inherit;cursor:pointer}[hidden]{display:none}
</style>
<body data-page="${g.slug}">
<main>
<nav><a href="/${path}">${g.home}</a>${tongues}</nav>
<article>
<h1>${g.h1}</h1>
<p class="answer">${g.answer}</p>
<figure><picture><source media="(max-width: 480px)" srcset="/${image}.phone.webp" width="${g.picture.phone[0]}" height="${g.picture.phone[1]}"><img src="/${image}.webp" width="${g.picture.size[0]}" height="${g.picture.size[1]}" alt="${g.picture.alt}"></picture><figcaption>${g.picture.note}</figcaption></figure>
${g.parts.map(([h, html]) => `<h2>${h}</h2>\n${html}`).join("\n")}
<h2>${g.faqH}</h2>
${g.faq.map(([q, a]) => `<h3>${q}</h3><p>${a}</p>`).join("\n")}
<h2>${g.get.h}</h2>
<p>${g.get.p}</p>
<p><a class="get" href="/mac" data-count="download-mac">${t.mac}</a></p>
<p>${t.or}</p>
<div class="cmd" data-count="copy-sh"><pre><code>curl -fsSL https://shikigami.leeguoo.com/install.sh | sh</code></pre><button type="button" data-done="${t.copied}" hidden>${t.copy}</button></div>
<p>${g.get.more}</p>
</article>
</main>
<script type="module" src="/guide.js"></script>
</body>
</html>
`;
};
