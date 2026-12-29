// The policy of privacy, which the apps and the App Store link to. It has to say what the code does: app/pair, app/keep.
const GH = "https://github.com/leeguooooo/shikigami";
type Policy = { title: string; description: string; home: string; other: string; date: string; lead: string; parts: [string, string[]][] };

export const privacyZh: Policy = {
  title: "隐私政策 · 式神", description: "式神的 iPhone 和 Mac App 会碰到哪些数据、存在哪里、经过谁。", home: "回首页", other: "English", date: "2026 年 12 月 30 日起生效",
  lead: "式神没有自己的服务器，也不用注册账号。开发者收不到你的消息、联系人或使用记录。App 里没有广告，也没有统计和跟踪。",
  parts: [
    ["iPhone App", [
      "它显示你自己那台 Mac 上的内容：对话的名字和状态、会话发来的请示。除了日报，这些内容不存在手机上，断开就没有了。",
      "手机上只存连接 Mac 用的密钥、那台 Mac 的名字、你选的语言，还有最近看过的 14 份日报。密钥放在 iOS 的钥匙串里，不会同步到别的设备。日报是加密的，解除配对时删掉。",
      "相机只用来扫配对二维码，画面不保存，也不发出去。点「粘贴链接」时才读剪贴板。",
      "「先看看演示」里全是编的数据，不连接任何东西。",
    ]],
    ["手机和 Mac 之间", [
      "两台设备之间端到端加密，能直连就直连。连不上时经过 Tailscale 的中继服务器：它看得到两边的网络地址和流量大小，看不到内容。Tailscale 怎么处理这些信息，见它的<a href=\"https://tailscale.com/privacy-policy\">隐私政策</a>。",
      "手机要在 Mac 或你自己的飞书里经你同意，才能连上。",
    ]],
    ["Mac 上的式神", [
      "消息、草稿和设置存在你自己的 Mac 上。读写消息用的是你自己的飞书、微信和邮箱账号，那些平台照它们自己的规定处理。",
      "拟回复、认日程这些事要用 AI：相关的消息会交给你自己安装并登录的 Codex 或 Claude Code，由 OpenAI 或 Anthropic 按你和它们的约定处理。这些功能要你先打开。",
      "Mac App 会到 GitHub 检查更新。",
    ]],
    ["Slack", [
      "连接 Slack 用的是你在自己工作区里创建的应用，只给你自己用。它能读你的私聊、看成员名单，并以你的名义发消息。只有你选了接频道，它才能读你所在的频道。",
      "token 存在你自己的 Mac 上，只有你的用户账号能读。式神直接连接 Slack，中间没有我们的服务器。",
      "你接管的私聊，还有频道里 @ 你的话题串，会存在这台 Mac 上，拟回复时交给上面说的 Codex 或 Claude Code。式神不拿这些消息训练模型。",
      "运行 <code>shikigami slack disconnect</code> 会删掉 token 并请 Slack 作废。应用本身在 <a href=\"https://api.slack.com/apps\">Slack 的应用页面</a>删除。",
    ]],
    ["删除数据", [
      "手机：在「设置」里点「断开配对」，密钥就删掉了。只删 App 不一定会清掉钥匙串，所以请先断开。在 Mac 的「设置 &gt; 手机」里也可以移除这台手机。",
      "Mac：数据在 <code>~/.shikigami</code> 和 <code>~/.ocs</code>，删掉这两个文件夹就没有了。",
      "撤回同意：在 iOS「设置」里可以关掉相机和本地网络权限。",
    ]],
    ["其他", [
      "如果你在 iOS 里打开了「与 App 开发者共享」，苹果会把崩溃报告给开发者，里面没有你的消息。",
      "式神是工作用的工具，不面向儿童。政策有改动会更新这一页，历史版本在 GitHub 上看得到。",
      `有问题请到 <a href="${GH}/issues">GitHub</a> 上提。那里是公开的，别贴聊天内容。`,
    ]],
  ],
};

export const privacyEn: Policy = {
  title: "Privacy policy · Shikigami", description: "What the Shikigami apps for iPhone and Mac handle, where it is kept, and whom it passes through.", home: "Home", other: "中文", date: "In effect since December 30, 2026",
  lead: "Shikigami has no server of its own and needs no account. Its developer receives none of your messages, contacts or usage. The apps have no ads, no analytics and no tracking.",
  parts: [
    ["The iPhone app", [
      "It shows what is on your own Mac: the names and states of chats, and requests from your sessions. Except for the daily reports, none of that is stored on the phone, and it is gone once you disconnect.",
      "The phone keeps only the key that connects it to your Mac, the name of that Mac, the language you chose, and the 14 daily reports you looked at last. The key is in the iOS keychain and is not synced to other devices. The reports are encrypted, and deleted when you unpair.",
      "The camera is used only to scan the pairing code. Its picture is neither saved nor sent. The clipboard is read only when you tap “Paste link”.",
      "Everything in “Try it with made-up data” is invented, and it connects to nothing.",
    ]],
    ["Between the phone and the Mac", [
      "The connection is encrypted from one device to the other, and direct where the networks allow it. Otherwise it goes through relay servers of Tailscale, which see the network addresses of both sides and how much is sent, but not what. See <a href=\"https://tailscale.com/privacy-policy\">Tailscale's privacy policy</a>.",
      "A phone is connected only after you agree, on the Mac or in your own Lark.",
    ]],
    ["Shikigami on the Mac", [
      "Messages, drafts and settings are kept on your own Mac. Messages are read and sent with your own Lark, WeChat and mail accounts, which those services handle under their own terms.",
      "Drafting replies and finding dates use AI: the messages concerned go to the Codex or Claude Code that you installed and signed in to, and OpenAI or Anthropic handle them under your agreement with them. You turn these features on yourself.",
      "The Mac app looks for updates on GitHub.",
    ]],
    ["Slack", [
      "Slack is connected with an app that you create in your own workspace, for yourself alone. It can read your direct chats, see the list of members, and write messages as you. It can read the channels you are in only if you choose to have channels answered.",
      "The tokens are kept on your own Mac, where only your user account can read them. Shikigami talks to Slack directly, with no server of ours in between.",
      "Direct chats that you hand over, and threads in channels that mention you, are kept on this Mac and go to the Codex or Claude Code named above when a reply is drafted. Shikigami trains no model with them.",
      "<code>shikigami slack disconnect</code> deletes the tokens and asks Slack to end them. The app itself is deleted on <a href=\"https://api.slack.com/apps\">Slack's page for apps</a>.",
    ]],
    ["Deleting data", [
      "Phone: “Unpair” in Settings deletes the key. Deleting only the app may leave it in the keychain, so unpair first. You can also remove the phone on the Mac, in Settings &gt; Phone.",
      "Mac: the data is in <code>~/.shikigami</code> and <code>~/.ocs</code>. Delete these two folders and it is gone.",
      "To withdraw a permission, turn off the camera or the local network for Shikigami in iOS Settings.",
    ]],
    ["Other", [
      "If you turned on “Share With App Developers” in iOS, Apple passes crash reports to the developer. They do not contain your messages.",
      "Shikigami is a tool for work and is not meant for children. Changes to this policy appear on this page, and earlier versions can be seen on GitHub.",
      `Questions: <a href="${GH}/issues">GitHub</a>. It is public, so please do not post what is in your chats.`,
    ]],
  ],
};

export const privacyPage = (p: Policy, lang: string, home: string, other: string, pick: string): string => `<!doctype html>
<html lang="${lang}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${p.title}</title>
<meta name="description" content="${p.description}">
<style>
:root{color-scheme:light dark;--bg:#fbf2df;--text:#0a1c55}
@media (prefers-color-scheme:dark){:root{--bg:#050d2e;--text:#fff6e3}}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.7 -apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC","Microsoft YaHei","Segoe UI",sans-serif}
main{max-width:42rem;margin:0 auto;padding:2rem 1.25rem 4rem}
nav{display:flex;gap:1.5rem;font-size:15px}
h1{font-size:2rem;line-height:1.25;margin:2rem 0 .25rem}h2{font-size:1.25rem;margin:2.25rem 0 .5rem}
a{color:inherit;text-underline-offset:.25em}ul{padding-left:1.2em;margin:0}li{margin:.5rem 0}small{opacity:.75}code{font-size:.9em}
</style>
<main>
<nav><a href="${home}">${p.home}</a><a href="${other}" onclick="${pick}">${p.other}</a></nav>
<h1>${p.title.split(" · ")[0]}</h1>
<small>${p.date}</small>
<p>${p.lead}</p>
${p.parts.map(([h, list]) => `<h2>${h}</h2>\n<ul>${list.map((x) => `<li>${x}</li>`).join("\n")}</ul>`).join("\n")}
</main>
</html>
`;
