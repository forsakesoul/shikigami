# 使用指南

[返回首页](../README.zh-CN.md) · [English](guide.md) · [值班](oncall.zh-CN.md) · [配置](configuration.zh-CN.md) · [运维](operations.zh-CN.md)

<p align="center">
  <img src="assets/handoff.png" width="100%" alt="从朝阳到星夜，一根红线连接手中的纸飞机与式神狐狸">
</p>

**随时有事，帮你顶一下。** 用你自己的账号，接着你手上的事做。你一开口，它就让开。

式神是一个开源的 AI 秘书，跑在你自己的电脑上。你不在的时候，它用你自己的账号回飞书和微信，用 Claude Code 或 Codex 接着办手上的事，要你定的才来问你。钉钉、Slack、Telegram 和 WhatsApp 也能连，还在试用。它和同名的桌面宠物、Steam 软件无关。

半夜，同事在飞书里说「登录又报 500 了」。如果还缺请求 ID，式神就问一句「把报错那次的 request ID 发我下」。同事接着说「找到了，刚才连错环境了」，那就不用回了。

**第一次先试一个会话。** [配置完成](#安装和更新)后，在 App 里选一个测试聊天。用飞书的，也可以给自己发 `Shikigami`，从菜单里选。在 App 里配置的，每个聊天软件刚连上时只写草稿，不发出去，你点了「直接替我回」才真的发。向导最后一步的「现在试一条」会拿一条已有的消息写份草稿给你看，不会发出去。也可以请对方发个问题，看草稿写得怎么样。开始真发以后，你在原来的聊天里回一句就能接手：从你最后一句算起，式神让开五分钟，然后自己继续。想一直自己聊，就点「暂停」。已经在发送途中的那条仍可能送达。扩大到群聊或全部聊天前，先看[控制与安全](#控制与安全)。

## 和你无缝切换

你去开会、睡觉或者忙别的，式神顶上。你回来，从它停下的地方接着做。

- **用你自己的账号。** 飞书、微信、钉钉、Slack、Telegram 和 WhatsApp，连上哪个就用你在哪个里的账号回，不用拉机器人进群，也不用让同事换个地方找你。
- **工作方式不用变。** 聊天还在原来的软件里，写代码还用 Claude Code 或 Codex。同事在群里回了话，原来那个开发会话会被叫醒，带着上下文接着做。
- **交出去和拿回来都很快。** 在 App 里点「接管」，或者运行 `shikigami oncall 接管小林`。用飞书的，给自己发「式神 接管小林」也行。你在那个聊天里一开口，它就让开五分钟，想一直自己聊就点「暂停」。
- **做事看得见。** 用 [Rex](oncall.zh-CN.md) 时，接管的会话就是一个标签。点进去能看到它在做什么，也能直接插话。没有 Rex 也能值班。
- **学你怎么说话、谁负责什么。** 它按[你的聊天习惯](configuration.zh-CN.md#聊天风格)起草。[分工](oncall.zh-CN.md#谁负责什么)要你打开才会从聊天里学，写回复时只用你确认过的。也可以[用你自己的 Skill 决定回复的口吻](configuration.zh-CN.md#用-skill-决定语气)。
- **装起来轻。** 只有一个程序，跑在你自己的电脑上。它不带模型，写回复和写代码都交给你已经装好的 AI 工具。

> [!NOTE]
> **开发预览** · 先从影子模式开始。当前版本只处理你选定的任务和会话。自动派发需要单独配置执行环境，默认不会接管全部聊天。值班代答一旦开启就会发出真实消息，建议先用[另一个账号演练](oncall.zh-CN.md#用另一个账号演练)。

## 24 小时值班

下班、睡觉或开会时，让式神用你自己的账号代答。一台不休眠的 Mac 就能跑，不用另备账号，也不一定要有飞书，连上一个你在用的聊天软件就行。连接飞书时会建一个只归你用的应用，在浏览器里点两次同意就行。

**不用飞书**，在 Mac App 里选聊天，或者在终端里运行 `shikigami oncall 接管小林`、`shikigami oncall 状态`、`shikigami oncall 我回来了`。

**用飞书**，给自己发 `式神`，点菜单下方的表情选范围：☕ 选人，🎉 选群，🔥 选整个 IM，核对后点 ✅。也可以直接发一句话：

| 发给自己 | 结果 |
| --- | --- |
| `式神 接管小林` | 代答和小林的私聊 |
| `式神 接管群 登录联调` | 代答这个群 |
| `式神 接管整个 IM` | 代答整个飞书，包括新出现的会话 |
| `式神 状态` | 看现在接管了谁，哪些等你处理 |
| `式神 我回来了` | 停止全部代答，收到一份交接小结 |

- **没回的也管。** 接管一个人或一个群时，Rex 里会自动开一个会话，查清之前没回的消息，起草好等你同意再发。
- **随时接手。** 你在某个会话里一开口，式神就让开，还没发出的草稿会取消。从你最后一句算起，五分钟后自己继续。想一直自己聊，就点「暂停」。
- **拿不准就停。** 不需要回的消息可以不回。遇到处理不了的消息，或无法确认是否送达时，式神会暂停这个会话，等你来看。
- **群有人跟。** 已有开发会话跟进的群仍由它回。全局接管时，如果那个会话掉线，值班会接上。会话关闭约半小时后，式神会问你要不要换一个。
- **看得到状态。** 用 Rex 时，跟进群的标签会显示 🟢 接管中、🔴 已断开或 ⚪ 不再接管，值班标签里能看到运行状态和最近的回复。

**微信账号有被处置的风险。** 据报道，微信 2026 年 12 月 3 日公告把自动回复和账号多开列为外挂，式神在微信里两样都沾，重要的微信号别用，见[值班说明](oncall.zh-CN.md#微信)。

值班装在 macOS 上，也可以装在 [Linux](oncall.zh-CN.md#linux) 和 [Windows](oncall.zh-CN.md#windows) 上（试用版）。在 Windows 上，Slack、Telegram 和钉钉还没有人试过，暂不支持微信。Windows x64 可在终端连接 WhatsApp。Mac 休眠、断网或登录过期时，值班会中断。安装方法和限制见[值班说明](oncall.zh-CN.md)。微信里可以[挑几个聊天让它回](oncall.zh-CN.md#微信)，[钉钉](oncall.zh-CN.md#钉钉)能代答私聊和群，[Slack](oncall.zh-CN.md#slack) 能代答私聊，[Telegram](oncall.zh-CN.md#telegram) 和 [WhatsApp](oncall.zh-CN.md#whatsapp) 能代答私聊和你选的群，都还在试用。这几个不装飞书也能用。

如果需要客户端和服务端一起查，可以[加入现有联调群](party.md)，也可以用下面的命令新建飞书私有群。执行后会直接邀请指定成员。

```sh
shikigami lark party new "Login API returns 500" --with client@example.com,backend@example.com
```

## 一次交接

下班前交给式神查的登录问题，回来后怎么接着看？

| 时机 | 你可以做什么 | 式神保留什么 |
| --- | --- | --- |
| 离开前 | 在任务评论中确认本次查询 | 任务内容、项目和授权范围 |
| 任务运行中 | 用 `runs --active` 查看任务，用 `attend` 接入 Rex 或加 `--here` 在当前终端接管 | 同一个运行 ID、进程和工作目录 |
| 暂时离开 | 用 `background` 关掉值守窗口 | 原进程继续执行 |
| 回来后 | 查看任务评论、证据和待确认项 | 已有结果和后续问题，供下一轮继续 |

```sh
shikigami runs
shikigami attend "$RUN_ID"
shikigami background "$RUN_ID"
```

把 `RUN_ID` 设为 `runs` 输出中的活动轮次 ID。在 Rex 里可以看进度，随时暂停或恢复，也可以取消这次运行。涉及宿主权限的提示仍需本人处理。

不装 Rex 也能用 [Orca 侧栏](../integrations/orca/) 或在当前终端执行 `shikigami attend "$RUN_ID" --here`。需要同步更新任务 worker。输入 `pause` 暂停，`continue` 继续，`detach` 退出接管。接管会替换之前的控制台，退出会解除暂停，任务继续运行。在式神配置里设 `"attendVia": "here"` 后，命令行默认在当前终端接管，临时用 Rex 可以加 `--rex`。如果启动任务时也不想打开 Rex，在 worker 配置里设 `"via": "headless"`。

## 系统架构

[![式神系统架构。飞书或钉钉的任务经平台适配、授权与调度交给 OCS，Rex 接入同一轮次，核验结果经发件箱写回。每个聊天平台各有一个回复轮询服务，负责唤醒原会话。](assets/architecture.zh-CN.svg)](assets/architecture.zh-CN.svg)

**同一账号，两条路径。** 任务控制器调度新工作并核验结果。回复轮询服务用 `ocs dm` 唤醒原会话，游标单独保存在 `$OCS_HOME/<平台>`，与任务数据库分开。

- **平台负责交互。** 每个平台是一层适配，调用平台自己的命令行工具，用你的账号授权：飞书用 [lark-cli](https://github.com/larksuite/cli)，钉钉用 [dws](https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli)，微信用 wechat-use，Slack 用你自己的用户 token 调 Web API，Telegram 用你的账号走 MTProto，WhatsApp 用 [wacli](https://github.com/openclaw/wacli)，邮件用 mail-use，X 的公开回复用 chrome-use，[私信接收用 X API](platforms.zh-CN.md#x-私信)。飞书命令行要通过你自己的应用工作，连接时会建好。
- **式神负责交接。** 本地 SQLite 记录事件、授权、轮次、待发通知和审计日志。服务重启后按运行 ID 核对进度，无法确认的轮次保留现场。
- **[OCS](https://github.com/leeguooooo/open-cross-session) 负责执行。** 通过命令行接入 Codex、Claude Code 或 Pi。执行端需支持托管轮次，可用 `ocs capabilities` 检查。仓库自带的隔离执行脚本面向 macOS。

## 推荐配 Rex 用

[Rex](https://www.superlogical.com/rex) 是一个终端，式神替你开的会话都在它的标签里。不装也能代答，装了能多做这些：

- **接管一个人或一个群，就多一个标签。** 会话先看之前没回的消息，查清楚，起草好等你同意。点进去能看到它做到哪，直接打字就能插话。
- **标签上有状态**：🟢 跟进中，🟡 暂停了，🔴 断开了，⚪️ 不再跟进。另有一个值班标签，写着接管了谁、最近回了什么。
- **关了也接得上。** 关掉的会话能接着原来的对话打开。只等消息的 Claude Code 会话还可以[自动收起](sessions.zh-CN.md)，来了消息再打开。

在 Mac App 里第一次点「开始」时可以一起装，也可以自己运行：

```sh
brew install --cask rex-app        # 或者 shikigami recommend install rex
```

Rex 免费，是 Superlogical 做的，不是我们的，要 Apple 芯片和 macOS 15 以上。别的电脑不用装，只是少了上面这几样。

## 安装和更新

macOS 和 Linux 用安装脚本。它从 [GitHub Releases](https://github.com/leeguooooo/shikigami/releases) 下载与当前架构匹配的二进制，验证 SHA-256，并在命令名可用时创建 `shiki` 别名。

```sh
curl -fsSL https://shikigami.leeguoo.com/install.sh | sh
```

这个网址打不开时，用 GitHub 上的同一个脚本：`curl -fsSL https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.sh | sh`

在 Mac 上还会装好 [Mac App](../app/README.md) 并打开，点「开始」，剩下的跟着窗口走。不想要 App 就设 `SHIKIGAMI_INSTALL_APP=0`。也可以只装 App，命令行程序由它来装。

安装脚本还会给这台电脑上的 Claude Code、Codex 和 Pi 装一个 [skill](../skills/shikigami/SKILL.md)，`shikigami upgrade` 时一起更新。新开一个会话，直接说要做什么，比如「接管这个飞书群」「现在接管了谁」，不用记命令。`shikigami skill uninstall` 可以删掉它，安装时设 `SHIKIGAMI_INSTALL_SKILL=0` 就不装。

Windows x64 用户在 PowerShell 中安装，完成后重新打开终端。

```powershell
irm https://shikigami.leeguoo.com/install.ps1 | iex
```

这个网址打不开时，用 GitHub 上的同一个脚本：`irm https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.ps1 | iex`

**习惯用 [Homebrew](https://brew.sh) 的**，也可以用它装。Linux 运行 `brew install leeguooooo/tap/shikigami`。Mac 上运行下面这条，会装好命令行和 App：

```sh
brew install --adopt leeguooooo/tap/shikigami leeguooooo/tap/shikigami-app
```

然后打开「式神」，点「开始」。第一次安装可能卡住不动，也不报错，[怎么办、以后怎么更新](oncall.zh-CN.md#用-homebrew-安装)见这里。用别的办法装的，以后也能换到 Homebrew：在「设置 > 通用」的「更新」里点「换过去」，设置和接管范围不变。

关掉的 Claude Code 或 Codex 会话想接着做，看[找回会话](sessions.zh-CN.md)。


想找某件事当时怎么定的、跟谁、在哪个会话，看[式神记得什么](memory.zh-CN.md)。

Mac 上的[值班服务](oncall.zh-CN.md#安装)从 v0.4.0 起支持群代理掉线后由全局值班接手。配置好 OCS、飞书 CLI 和任意一个 AI（Codex、Claude Code、OpenCode、Pi 或本机模型）后，在可信的 Git 项目目录里运行 `shikigami oncall install`，在 Windows 上不必在项目目录里。不用飞书的，改为运行 `shikigami oncall prepare`。给自己发「式神」打开菜单，选定范围后才开始代答。

式神会自己更新。只要你在用它，或者它有服务在运行，大约每小时查一次，有新版就挑没在写稿、没在发消息的时候装上。各台电脑在发版后三小时内错开安装，万一版本有问题还来得及撤回。正在运行的服务会一起换新，接管范围不变。不想要就运行 `shikigami upgrade --auto off`，或者在 Mac App 的设置里关掉，两处是同一个开关。想稳一点，运行 `shikigami upgrade --auto steady`，或者在 App 的「设置 > 通用 > 什么时候更新」里选「稳一点」：只装发布满 3 天、没有撤回的版本，严重问题的修复不等，马上装。`--auto on` 改回来。用 Homebrew 装的命令行只能装到最新版，所以选了「稳一点」会等最新版满 3 天，一直等不到的话，落后 7 天就更新。App 装好新版后会趁你不用时自己重开，不想要就关掉「装好后自动重开」。`shikigami upgrade` 马上更新，`--check` 只查不改，会写明落后几天、新版多了什么。关掉了自动更新、被 Homebrew 固定了版本或一直装不上时，会话里会说一次新版多了什么；落后超过 7 天，值班服务和 App 也各说一次。GitHub 连不上时，改向 shikigami.leeguoo.com 问最新版本号；连续两天都问不到，也会告诉你。CI 里、设了 `SHIKIGAMI_NO_UPDATE_CHECK=1`、从源码运行时都不会自动更新。0.2.0 之前的版本没有 `upgrade`，需要重跑一次安装脚本。你装的其他工具可以交给 [use 管理器](https://github.com/leeguooooo/plugins/blob/main/docs/use-manager.md)更新。

之前使用 `ocs lark` 的用户请先阅读[轮询服务迁移指南](lark.md#migrate-from-ocs-lark)。保留原来的状态目录，避免同时运行两个轮询进程。

| 我想…… | 从这里开始 |
| --- | --- |
| 用一条自己的飞书任务验证轮询 | [配置影子模式](configuration.zh-CN.md#先验证读取) |
| 离开时让式神代答飞书 | [24 小时值班](oncall.zh-CN.md) |
| 某个群或项目的事让同事替你定 | [让别人替你决定](delegates.zh-CN.md) |
| 把复杂任务交给你装的程序 | [插件](plugins.zh-CN.md) |
| 到时候帮你问人一句，有回音叫你 | [跟进](oncall.zh-CN.md#跟进到时候帮你问一句) |
| 等同事回复后唤醒原来的开发会话 | [飞书消息跟进](lark.md) · [钉钉、微信、Slack、Telegram、WhatsApp、邮件和 X](platforms.zh-CN.md#回复唤醒) |
| 手动看一次小红书、抖音的评论 | [小红书和抖音](platforms.zh-CN.md#小红书和抖音) |
| 把一个私聊交给专门的会话 | [交接私聊](handoff.zh-CN.md) |
| 用钉钉待办派发任务 | [平台接入](platforms.zh-CN.md#钉钉) |
| 接入新的聊天或任务平台 | [接入新平台](platforms.zh-CN.md#接入新平台) |
| 在支持群里处理提及和回复 | [群协作](party.md) |
| 查看当前授权范围、接入模型 | [执行边界](configuration.zh-CN.md#执行边界) |

<details>
<summary>用 Bun 从源码运行</summary>

```sh
git clone https://github.com/leeguooooo/shikigami.git
cd shikigami
bun install --frozen-lockfile --ignore-scripts
bun src/cli.ts help
```

</details>

## 控制与安全

| 命令 | 用途 |
| --- | --- |
| `shikigami doctor` | 值班不回时，查出原因和修复命令。配置了任务执行的，查账号、任务读取权限和执行环境 |
| `shikigami status` | 查看服务、队列、运行中的任务与熔断状态 |
| `shikigami pause` / `resume` | 暂停或恢复新任务派发 |
| `shikigami cancel <run-id>` | 取消指定轮次 |
| `shikigami stop-all` | 暂停派发并逐一核对活动进程 |
| `shikigami report` | 让 AI [反馈式神自己的问题](../CONTRIBUTING.zh-CN.md#ai-反馈) |

> [!IMPORTANT]
> 飞书消息以你的身份发出。手动发送命令会真实发送，即使任务服务正在影子模式运行。自动流程中的外部发送和生产操作需要单独批准。急停返回的 `unverified` 非空时，仍有进程需要核对。

### 匿名统计

每台电脑每天最多报一次：式神和 App 的版本、系统和芯片、界面语言、连了哪几种聊天软件、值班开没开、哪一周装的、是不是本周和本月第一次。还有设置走到了哪一步，前一天有没有发过消息、有没有写过草稿，出过哪类故障，用的是 Claude 还是 Codex。不报编号、账号、名字、聊天内容和报错原文，服务器只存合计。你愿意才报，再过 24 小时发第一次。Mac App 走完第一次设置会弹窗问一次，没有 App 的由安装脚本在终端里问一次。直接关窗、直接回车、30 秒没回答都不报。选了不愿意，以后不再问，功能一样不少。以后加了新的几项，会再问已经同意的人，没选之前只报原来那些，选不愿意就全部停掉。

```sh
shikigami stats show   # 下一次要发的原文
shikigami stats off    # 关掉，以后什么都不发
```

要彻底禁止，设 `DO_NOT_TRACK=1` 或 `SHIKIGAMI_NO_STATS=1`，或者建一个空文件 `~/.config/shikigami/no-stats`。给整台电脑禁止，就建 `/etc/shikigami/no-stats`，Windows 上是 `%ProgramData%\Shikigami\no-stats`。细节见[隐私政策](https://shikigami.leeguoo.com/privacy/)，[服务端](../stats/README.md)也在这个仓库里。

消息跟进与群协作源自 [Open Cross Session](https://github.com/leeguooooo/open-cross-session)。
