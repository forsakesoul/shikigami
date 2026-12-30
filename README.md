<p align="center">
  <img src="docs/assets/handoff.png" width="100%" alt="A paper plane passes from a human hand at sunrise to a fox spirit under the stars">
</p>

<h1 align="center">
  <img src="docs/assets/shikigami.png" width="48" alt=""> Shikigami · 式神
</h1>

<p align="center"><sub>Shikigami (shee-kee-GAH-mee, 式神): in Japanese folklore, a spirit that runs errands for its master.</sub></p>

<p align="center"><strong>An open source AI secretary that answers your chats from your own account while you are away.</strong><br>It writes with the Claude Code or Codex you already have.</p>

<h3 align="center">Lark / Feishu &nbsp;·&nbsp; WeChat &nbsp;·&nbsp; DingTalk &nbsp;·&nbsp; Slack &nbsp;·&nbsp; Telegram &nbsp;·&nbsp; WhatsApp</h3>

<p align="center">
  <img src="site/assets/app.en.webp" width="720" alt="The Mac app: on call, covering 6 chats, with a list of things that wait for your Agree or Refuse">
  <br><sub>The Mac app with made-up people and projects.</sub>
</p>

## Quick start

```sh
brew install --adopt leeguooooo/tap/shikigami leeguooooo/tap/shikigami-app
```

Open Shikigami on your Mac, press **Start** and pick one test chat. You see drafts, and nothing is sent until you choose **Answer for real**.

[Linux, Windows or without Homebrew](docs/guide.md#installing-and-updating) · [Website](https://shikigami.leeguoo.com/en/) · [Guide](docs/guide.md) · [简体中文](README.zh-CN.md)

### Chat apps

One is enough, and none needs another.

| | Mac | Linux | Windows | Direct chats | Groups | Status |
| --- | --- | --- | --- | --- | --- | --- |
| [Lark / Feishu](docs/oncall.md) | yes | trial | trial | chosen ones or all | chosen ones or all | in regular use |
| [WeChat](docs/oncall.md#wechat) | Apple silicon only | no | no | chosen ones, or all where you have written before | chosen ones | in regular use, **your account may be penalised** |
| [DingTalk](docs/oncall.md#dingtalk) | yes | trial | trial | chosen ones, or all where you have written before | chosen ones | trial, not yet run with a real account |
| [Slack](docs/oncall.md#slack) | yes | trial | trial | chosen ones, or all where you have written before | chosen channels, when you are mentioned | trial, not yet run with a real workspace |
| [Telegram](docs/oncall.md#telegram) | yes | trial | trial | chosen ones, or all where you have written before | chosen ones, when you are mentioned or replied to | trial, not yet run with a real account |
| [WhatsApp](docs/oncall.md#whatsapp) | macOS 15 or later | trial | no | chosen ones, or all where you have talked before | chosen ones | trial, not yet run with a real account, which may be restricted |

Nobody has tried DingTalk, Slack or Telegram on Windows yet.

Mail and Douyin are something else, not chats it answers for you. With [mail-use](https://github.com/leeguooooo/mail-use), a session wakes when the answer to a mail arrives, and mails that need something from you can become to-dos. With [chrome-use](https://github.com/leeguooooo/chrome-use), the Mac app reads new comments under your Douyin videos and drafts replies, and you send each one yourself.

<p align="center">
  <a href="https://github.com/leeguooooo/shikigami/actions/workflows/ci.yml"><img src="https://github.com/leeguooooo/shikigami/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-20375D" alt="MIT License"></a>
  <a href="#read-this-first"><img src="https://img.shields.io/badge/status-preview-B83A30" alt="Preview"></a>
</p>

## Read this first

> [!WARNING]
> **WeChat may penalise your account.** It reportedly announced on December 3, 2026 that automatic replies and running several WeChats count as banned tools. Shikigami does both there, so do not use a WeChat account that matters to you: [more on this](docs/oncall.md#wechat). [Telegram](docs/oncall.md#telegram) and [WhatsApp](docs/oncall.md#whatsapp) may restrict an account too.

> [!NOTE]
> **Developer preview.** Once a chat is answered for real, messages go out under your name. Start with one test chat, or try a [two-account drill](docs/oncall.md#rehearse-with-a-second-account).

## What it does

- **Answers as you.** There is no bot to add to a group. Colleagues write to you where they always do, and drafts follow [your chat style](docs/configuration.md#chat-style).
- **Steps aside when you speak.** Write in a chat yourself and it keeps quiet there until five minutes after your last message. Pause the chat to keep it to yourself.
- **Asks when you have to decide.** Requests from your sessions, such as a release, wait in one list for your yes or no. When it is unsure about a chat, it pauses that chat until you look.
- **Carries on with your work.** When a colleague answers in a group, the Claude Code or Codex session that asked wakes up and continues with its context.
- **Runs on your own computer, on your own accounts.** It reads and writes only what your own signed-in accounts can see. It brings no model of its own: replies and code are written by the AI tools you have.

If a teammate writes “Login is returning 500 again” at 2 a.m. and the request ID is missing, a useful reply is “Can you send the request ID?” If they follow up with “Found it, wrong environment,” the best reply is silence.

## On call around the clock

One Mac that stays awake is enough, with any one chat app that you use. Choose chats in the app, or in a terminal:

```sh
shikigami oncall cover Alex
shikigami oncall status
shikigami oncall take back
```

With Lark, sending yourself `Shikigami cover Alex` does it too. WeChat goes through [wechat-use](https://github.com/leeguooooo/wechat-use), which reads and sends on your Mac, while Shikigami decides whether to answer and what. It stops while the Mac sleeps, is offline or has an expired login. [Linux](docs/oncall.md#linux) and [Windows](docs/oncall.md#windows) have trial versions, without WeChat on Windows.

## Documentation

| | |
| --- | --- |
| [Guide](docs/guide.md) | The whole picture: handing over, [architecture](docs/guide.md#architecture), [Rex](docs/guide.md#better-with-rex), [installing and updating](docs/guide.md#installing-and-updating) |
| [On call](docs/oncall.md) | Setup and limits for each chat app |
| [Configuration](docs/configuration.md) · [Operations](docs/operations.md) | Permissions, running tasks, recovery |
| [Controls and safety](docs/guide.md#controls-and-safety) | Pause, cancel and stop everything |
| [Plugins](docs/plugins.md) · [Platforms](docs/platforms.md) | Extend it, or add another chat app |

**Privacy.** Shikigami keeps its records on your computer. What it answers goes to the AI you chose. Once a day at most it sends an [anonymous count](docs/guide.md#the-anonymous-count) without ids, names or anything from your chats, and not before you have seen the explanation. `shikigami stats off` turns it off.

## Projects that go with it

Each works on its own, too.

- [wechat-use](https://github.com/leeguooooo/wechat-use): look something up in your WeChat history, or send one message from a script or an agent. Shikigami needs it for WeChat. The account risk above applies to it as well.
- [mail-use](https://github.com/leeguooooo/mail-use): search, read and send mail from Gmail, QQ, 163 or any IMAP account in the terminal.
- [chrome-use](https://github.com/leeguooooo/chrome-use): let an agent work on websites where you are already signed in.
- [iphone-use](https://github.com/leeguooooo/iphone-use): let a session do what only the phone can, in apps without an API. Shikigami runs without it.
- [Open Cross Session](https://github.com/leeguooooo/open-cross-session): let Claude Code and Codex sessions message and wake each other. Shikigami wakes your sessions through it.

## Contribute

Read the [contributing guide](CONTRIBUTING.md) before opening an [issue](https://github.com/leeguooooo/shikigami/issues) or a pull request. Remove conversation content, account identifiers and credentials from reports.

Released under the [MIT license](LICENSE). Not related to the desktop companions and the Steam app of the same name.
