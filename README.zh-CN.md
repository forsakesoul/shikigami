<p align="center">
  <img src="docs/assets/handoff.png" width="100%" alt="从朝阳到星夜，一根红线连接手中的纸飞机与式神狐狸">
</p>

<h1 align="center">
  <img src="docs/assets/shikigami.png" width="48" alt=""> Shikigami · 式神
</h1>

<p align="center"><sub>式神 shì shén，英文名 Shikigami 读 shee-kee-GAH-mee</sub></p>

<p align="center"><strong>开源的 AI 秘书，你不在的时候，用你自己的账号替你回消息。</strong><br>回复由你已经装好的 Claude Code 或 Codex 来写。</p>

<h3 align="center">飞书 / Lark &nbsp;·&nbsp; 微信 &nbsp;·&nbsp; 钉钉 &nbsp;·&nbsp; Slack &nbsp;·&nbsp; Telegram &nbsp;·&nbsp; WhatsApp</h3>

<p align="center">
  <img src="site/assets/app.zh.webp" width="720" alt="Mac App 的总览页：正在值班，接管 6 个对话，下面列着等你点同意或不同意的事">
  <br><sub>Mac App 的总览页，图中的人和项目都是编的。</sub>
</p>

## 快速开始

```sh
brew install --adopt leeguooooo/tap/shikigami leeguooooo/tap/shikigami-app
```

在 Mac 上打开「式神」，点**开始**，先选一个测试聊天。这时只写草稿给你看，你点了**直接替我回**才真的发。

[Linux、Windows 和不用 Homebrew 的装法](docs/guide.zh-CN.md#安装和更新) · [官网](https://shikigami.leeguoo.com/) · [使用指南](docs/guide.zh-CN.md) · [English](README.md)

### 支持的聊天软件

连上一个就能用，互相不依赖。

| | Mac | Linux | Windows | 私聊 | 群 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| [飞书 / Lark](docs/oncall.zh-CN.md) | 能用 | 试用 | 试用 | 挑几个，或者全部 | 挑几个，或者全部 | 正式 |
| [微信](docs/oncall.zh-CN.md#微信) | 只支持 Apple 芯片 | 不能 | 不能 | 挑几个，或者你说过话的全部 | 一个个挑 | 正式，**账号有被处置的风险** |
| [钉钉](docs/oncall.zh-CN.md#钉钉) | 能用 | 试用 | 试用 | 挑几个，或者你说过话的全部 | 一个个挑 | 试用，没用真实账号跑过 |
| [Slack](docs/oncall.zh-CN.md#slack) | 能用 | 试用 | 试用 | 挑几个，或者你说过话的全部 | 挑频道，@你才回 | 试用，没用真实工作区跑过 |
| [Telegram](docs/oncall.zh-CN.md#telegram) | 能用 | 试用 | 试用 | 挑几个，或者你说过话的全部 | 一个个挑，@你或回复你才回 | 试用，没用真实账号跑过 |
| [WhatsApp](docs/oncall.zh-CN.md#whatsapp) | macOS 15 以上 | 试用 | 不能 | 挑几个，或者聊过的全部 | 一个个挑 | 试用，没用真实账号跑过，账号可能被限制 |

钉钉、Slack 和 Telegram 在 Windows 上还没有人试过。

邮件和抖音不算聊天代答。装了 [mail-use](https://github.com/leeguooooo/mail-use)，等的邮件有了回信会叫醒会话，邮件里要你办的事也能记成待办。装了 [chrome-use](https://github.com/leeguooooo/chrome-use)，Mac App 会看你抖音作品下的新评论，写好回复草稿，每一条都由你点发送。

<p align="center">
  <a href="https://github.com/leeguooooo/shikigami/actions/workflows/ci.yml"><img src="https://github.com/leeguooooo/shikigami/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-20375D" alt="MIT License"></a>
  <a href="#先看这两条"><img src="https://img.shields.io/badge/status-preview-B83A30" alt="开发预览"></a>
</p>

## 先看这两条

> [!WARNING]
> **微信账号有被处置的风险。** 据报道，微信 2026 年 12 月 3 日公告把自动回复和账号多开列为外挂，式神在微信里两样都沾，重要的微信号别用，见[值班说明](docs/oncall.zh-CN.md#微信)。[Telegram](docs/oncall.zh-CN.md#telegram) 和 [WhatsApp](docs/oncall.zh-CN.md#whatsapp) 也可能限制账号。

> [!NOTE]
> **现在是开发预览版。** 一个聊天开始真发以后，消息就以你的名义发出去。先拿一个测试聊天试，或者[用另一个账号演练](docs/oncall.zh-CN.md#用另一个账号演练)。

## 它能做什么

- **用你自己的账号回。** 不用拉机器人进群，同事照常找你。草稿按[你的聊天习惯](docs/configuration.zh-CN.md#聊天风格)写。
- **你一开口它就让开。** 你在某个聊天里说了话，从最后一句算起，它安静五分钟再继续。想一直自己聊，就点「暂停」。
- **要你定的才来问你。** 发版这类事，会话会先来请示，都列在一处等你点。某个聊天它拿不准，就先停下等你看。
- **接着办手上的事。** 同事在群里回了话，原来那个 Claude Code 或 Codex 会话会被叫醒，带着上下文接着做。
- **跑在你自己的电脑上，只用你自己的账号。** 它只读写你本人登录的账号里的数据。它不带模型，写回复和写代码都交给你已经装好的 AI 工具。

半夜，同事说「登录又报 500 了」。如果还缺请求 ID，式神就问一句「把报错那次的 request ID 发我下」。同事接着说「找到了，刚才连错环境了」，那就不用回了。

## 24 小时值班

一台不休眠的 Mac，连上一个你在用的聊天软件就行。在 App 里选聊天，或者在终端里运行：

```sh
shikigami oncall 接管小林
shikigami oncall 状态
shikigami oncall 我回来了
```

用飞书的，给自己发「式神 接管小林」也行。微信这一段由 [wechat-use](https://github.com/leeguooooo/wechat-use) 在你的 Mac 上收发，要不要回、回什么由式神定。Mac 休眠、断网或登录过期时，值班会中断。[Linux](docs/oncall.zh-CN.md#linux) 和 [Windows](docs/oncall.zh-CN.md#windows) 有试用版，Windows 上接不了微信。

## 文档

| | |
| --- | --- |
| [使用指南](docs/guide.zh-CN.md) | 怎么交接、[系统架构](docs/guide.zh-CN.md#系统架构)、[配 Rex 用](docs/guide.zh-CN.md#推荐配-rex-用)、[安装和更新](docs/guide.zh-CN.md#安装和更新) |
| [24 小时值班](docs/oncall.zh-CN.md) | 每个聊天软件怎么连，有哪些限制 |
| [配置](docs/configuration.zh-CN.md) · [运维](docs/operations.zh-CN.md) | 权限、执行任务、出问题后怎么恢复 |
| [控制与安全](docs/guide.zh-CN.md#控制与安全) | 暂停、取消、全部停掉 |
| [插件](docs/plugins.zh-CN.md) · [平台](docs/platforms.zh-CN.md) | 扩展功能，接入别的聊天软件 |

**隐私。** 式神的记录存在你自己的电脑上，要回的内容会交给你选的 AI。它每天最多报一次[匿名统计](docs/guide.zh-CN.md#匿名统计)，不含编号、名字和聊天内容，你看过说明以后才会报。`shikigami stats off` 可以关掉。

## 一起用的项目

这几个单独装也能用。

- [wechat-use](https://github.com/leeguooooo/wechat-use)：翻微信聊天记录，或者从脚本、AI 助手里发一条微信。式神接微信要靠它，上面说的账号风险它也有。
- [mail-use](https://github.com/leeguooooo/mail-use)：在终端里查邮件、发邮件，Gmail、QQ、163 和别的 IMAP 邮箱都行。
- [chrome-use](https://github.com/leeguooooo/chrome-use)：让 AI 助手在你已经登录的网站上操作。
- [iphone-use](https://github.com/leeguooooo/iphone-use)：只有手机上能做的事，让会话去你的 iPhone 上点。式神不装它也能跑。
- [Open Cross Session](https://github.com/leeguooooo/open-cross-session)：让 Claude Code 和 Codex 的会话互相发消息、互相叫醒。式神叫醒会话用的就是它。

## 参与项目

欢迎提交 [Issue](https://github.com/leeguooooo/shikigami/issues) 或 Pull Request。请先阅读[贡献指南](CONTRIBUTING.zh-CN.md)。报告问题前，请移除会话内容、账号标识和凭据。

本项目采用 [MIT 许可证](LICENSE)，和同名的桌面宠物、Steam 软件无关。
