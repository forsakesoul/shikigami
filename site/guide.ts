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
  picture: { name: string; alt: string; note: string };
  parts: [string, string][];
  faqH: string; faq: [string, string][];
  get: { h: string; p: string; mac: string; or: string; copy: string; copied: string; more: string };
}
const list = (tag: "ul" | "ol", items: string[]) => `<${tag}>${items.map((x) => `<li>${x}</li>`).join("")}</${tag}>`;
const table = (head: string[], rows: string[][]) => `<div class="wide"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(([a, ...rest]) => `<tr><th scope="row">${a}</th>${rest.map((x, i) => `<td data-is="${head[i + 1]}">${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

export const guidesZh: Guide[] = [{
  slug: "group-questions",
  title: "群里总问重复的问题，怎么让 AI 先答，拿不准再叫你",
  h1: "群里总问重复的问题，怎么让 AI 先答",
  description: "把常见问题写成一份资料，让 AI 照着写草稿，你点了才发到群里。Telegram、飞书和 Slack 群分别怎么设，哪些问题它不会自己答，什么情况别用它。",
  home: "回首页",
  answer: "把常见问题和答案写成一份文档，让 AI 照着写回复，先给你看，你点了才发。看几天觉得稳了，再让常见的那几种直接发，退款、账号这类一直留给你。",
  picture: { name: "front", alt: "群前台页：阿木问打开大文件就退出，下面有写好的草稿和「发送」；晚风问能不能退款，写着「要你自己来答，没有写草稿」", note: "App 的真实界面，人和问题是编的。第一条照文档写好了草稿，第二条问退款，留给你答。" },
  parts: [
    ["看你的群在哪个软件", "<p>下面说的是用式神来做。它是跑在你自己电脑上的开源程序，回复由你已经装好的 Claude Code 或 Codex 来写。</p>" + table(["群", "谁来答", "什么时候答", "现在的状态"], [
      ["Telegram 用户群", "你自己建的机器人，叫「群前台」", "有人 @ 它或者回复它", "试用，还没有用真实的群试过"],
      ["飞书工作群", "你自己的账号", "有人找你，或者没人答而它答得上", "真实账号上用过"],
      ["Slack 频道", "你自己的账号", "有人 @ 你，回在那条消息的话题串里", "试用，还没有用真实账号跑过"],
    ])],
    ["Telegram 群：五步", list("ol", [
      "<b>写资料。</b>把问得最多的问题和答案写成 <code>.md</code> 或 <code>.txt</code>，最多 5 个文件，每个 100 KB 以内。里面写的都可能被说给群里的人听，内部备注别放进来。产品有公开的 GitHub 仓库，也可以填上，它会查 README 和 <code>docs</code>。",
      "<b>建机器人。</b>在 Mac App 的「设置 &gt; 聊天软件」里，点「Telegram 群机器人」旁边的「连接」。到 BotFather 发 <code>/newbot</code>，复制 token，窗口会自动填好。",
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
  get: { h: "先拿一个测试群试", p: "要先装好并登录 Claude Code 或 Codex。群前台在 Mac App 里设最方便。", mac: "下载 Mac 版", or: "也可以在终端运行：", copy: "复制", copied: "复制好了", more: `<a href="${doc("platforms.zh-CN.md")}#群机器人群前台">群前台的完整说明</a>` },
}];

const plain = (s: string) => s.replace(/<[^>]+>/g, "");
export const guidePage = (g: Guide, lang: string, brand: string, base: string, path: string): string => {
  const url = `${base}${path}guide/${g.slug}/`, code = lang.slice(0, 2), image = `assets/${g.picture.name}.${code}`;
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
<meta property="og:type" content="article"><meta property="og:title" content="${g.title}"><meta property="og:description" content="${g.description}"><meta property="og:url" content="${url}"><meta property="og:image" content="${base}assets/og.${code}.jpg">
<script type="application/ld+json">${JSON.stringify(ld).replaceAll("</", "<\\/")}</script>
<style>
${PLAIN}
.answer{font-size:1.15rem;margin:1rem 0 1.5rem}ol{padding-left:1.4em;margin:0}h3{font-size:1rem;margin:1.25rem 0 .25rem}h3+p{margin:0}
figure{margin:1.5rem 0}figure img{display:block;width:100%;height:auto;border-radius:12px;border:1px solid #8884}figcaption{font-size:15px;opacity:.75;margin-top:.5rem}
.wide{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:34rem;font-size:15px;line-height:1.5}th,td{text-align:left;vertical-align:top;padding:.6rem .75rem .6rem 0;border-top:1px solid #8886}thead th{border-top:0;opacity:.75;font-weight:400}
@media(max-width:600px){table{min-width:0}thead{display:none}tr,tbody th,td{display:block}tr{border-top:1px solid #8886;padding:.6rem 0}tbody th,td{border:0;padding:.1rem 0}td::before{content:attr(data-is) "：";opacity:.75}}
.get{display:inline-block;margin:.25rem 0;padding:.6rem 1.25rem;border-radius:8px;background:var(--text);color:var(--bg);text-decoration:none;font-weight:600}.cmd{display:flex;gap:.5rem;align-items:stretch}pre{flex:1;min-width:0;overflow-x:auto;margin:0;padding:.75rem 1rem;background:#8882;border-radius:8px}button{font:inherit;font-size:15px;padding:0 1rem;border:1px solid #8888;border-radius:8px;background:none;color:inherit;cursor:pointer}[hidden]{display:none}
</style>
<body data-page="${g.slug}">
<main>
<nav><a href="/${path}">${g.home}</a></nav>
<article>
<h1>${g.h1}</h1>
<p class="answer">${g.answer}</p>
<figure><picture><source media="(max-width: 480px)" srcset="/${image}.phone.webp" width="387" height="440"><img src="/${image}.webp" width="587" height="440" alt="${g.picture.alt}"></picture><figcaption>${g.picture.note}</figcaption></figure>
${g.parts.map(([h, html]) => `<h2>${h}</h2>\n${html}`).join("\n")}
<h2>${g.faqH}</h2>
${g.faq.map(([q, a]) => `<h3>${q}</h3><p>${a}</p>`).join("\n")}
<h2>${g.get.h}</h2>
<p>${g.get.p}</p>
<p><a class="get" href="/mac" data-count="download-mac">${g.get.mac}</a></p>
<p>${g.get.or}</p>
<div class="cmd" data-count="copy-sh"><pre><code>curl -fsSL https://shikigami.leeguoo.com/install.sh | sh</code></pre><button type="button" data-done="${g.get.copied}" hidden>${g.get.copy}</button></div>
<p>${g.get.more}</p>
</article>
</main>
<script type="module" src="/guide.js"></script>
</body>
</html>
`;
};
