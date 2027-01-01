# 平台接入

[首页](../README.zh-CN.md) · [English](platforms.md) · [配置](configuration.zh-CN.md)

式神通过 `src/platforms/<id>/` 下的适配层接入聊天和任务服务。每个适配层调用该服务自己的命令行工具，用你已登录的账号。Slack 和 Telegram 没有这样的工具：Slack 用你自己的用户 token 直接调 Web API，Telegram 通过 [GramJS](https://github.com/gram-js/gramjs) 用你的账号走 MTProto。核心代码（engine、service、policy、wake）只认 [`src/platforms/types.ts`](../src/platforms/types.ts) 里的接口和 [`src/platforms/index.ts`](../src/platforms/index.ts) 里的注册表。

| | 飞书 | 钉钉 | 微信 | Slack | Telegram | WhatsApp | 邮件 | X |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 命令行工具 | [lark-cli](https://github.com/larksuite/cli) | [dws](https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli) | wechat-use（macOS） | Web API，用你的用户 token | MTProto（GramJS），用你的账号 | [wacli](https://github.com/openclaw/wacli)，已关联设备 | [mail-use](https://github.com/leeguooooo/mail-use) | [chrome-use](https://github.com/leeguooooo/chrome-use)，用你的 Chrome  / 私信使用 OAuth |
| 任务（`serve`、`once`） | 支持 | 支持，来自待办 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| 群提问（`groups`） | 支持 | 支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| 回复唤醒 | `shikigami lark …` | `shikigami dingtalk …` | `shikigami wechat …` | `shikigami slack …` | `shikigami telegram …` | `shikigami whatsapp …` | `shikigami mail …` | `shikigami x …` / `shikigami xdm …` |
| 话题内回复 | 支持 | 支持 | 不支持 | 支持 | 不支持 | 不支持 | 支持 | 不支持 |
| 群协作（party） | 支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| [话题交给会话](handoff.zh-CN.md#一个私聊里有好几件事) | 支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| 图片转任务附件 | 支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| [值班](oncall.zh-CN.md) | 支持 | [试用](oncall.zh-CN.md#钉钉) | [选定的聊天](oncall.zh-CN.md#微信)，macOS | [私聊和 @ 你的，试用](oncall.zh-CN.md#slack) | [私聊和 @ 你的，试用](oncall.zh-CN.md#telegram) | [试用](oncall.zh-CN.md#whatsapp) | 不支持 | 不支持 |
| 真实账号验证 | 已验证 | 未验证 | 发送和整群唤醒已验证 | 未验证 | 未验证 | 未验证 | 只验证了读取  | 仅公开消息读取 |

## 回复唤醒

各聊天平台命令相同。经式神发出的消息，有人回复时轮询服务会唤醒你的会话：

```sh
shikigami dingtalk send -- --group cidXXXX --text "你那边构建过了吗？" --yes
shikigami wechat send -- --recipient "Alice" --text "你那边构建过了吗？"
shikigami slack send -- --channel C0123ABCD --text "你那边构建过了吗？"
shikigami telegram send -- --chat @alice --text "你那边构建过了吗？"
shikigami whatsapp send -- --chat 15550100001@s.whatsapp.net --text "你那边构建过了吗？"
shikigami mail send -- --to alice@example.com --subject "构建" --body "你那边构建过了吗？" --confirm
shikigami dingtalk list
shikigami dingtalk status
```

`--` 之后的参数原样交给平台工具。每个平台单独跑一个轮询进程，游标存在 `$OCS_HOME/<id>`，互不影响。`autostart on` 按平台分别装登录项。

群消息的正文里写「@名字」只是普通文字，对方收不到提醒，别人也看得出是假的。式神会在发出前拦下来，让会话去掉 @ 再发。Telegram 的 @用户名、Slack 和钉钉的 `<@编号>` 是真的 @，照常发；私聊不拦。你让会话原样发时，它会加 `--now`（值班的 `oncall say` 是 `--agreed`）。

不带 AI 标记的聊天里，写得太长也看得出是 AI。会话在任何一个聊天软件里发消息前（包括 `oncall say`），会先和你平时在这个聊天里打的字比长度。你最近三天在那里打字不到 5 条，就和别人写的比。超过平时的 4 倍，而且中文超过 60 字、英文超过 160 个字母，就退回一次让会话写短，同时把你写法的要点再给它看一遍。你同意过原样发，或者确实要这么长，会话把同一条命令再运行一次就发出去。飞书里会话加入的群早就有这个检查，用 `--long` 放行。聊天里消息太少、没法比的，不检查。

连续 3 分钟一条都读不到时，最近一小时在那里发过消息的会话会收到一次通知，恢复后再收到一次，先看这段时间来了什么，再决定还发不发。没发出去的不会自动补发。只是在等回复的会话不会为此叫醒，漏掉的消息恢复后照常送到。中断期间用式神读或发失败，会当场写明已经中断多久和原因。

## 钉钉

dws 还在共创阶段，要先由组织管理员开通命令行权限。在 App 的设置里点「登录」，或运行 `shikigami dingtalk connect`（国际版钉钉加 `--intl`）。没装 dws 会自动装 1.0.74，核对官方公布的校验值，再在浏览器里打开钉钉官方的登录页。组织还没开通时，在那个页面上向管理员提交申请，批准后再登录一次。Windows 上要自己装 dws，再运行 `dws auth login`。**还没有用真实的组织试过。**

- **发送要带 `--yes`。** 非交互环境下不带它，dws 会拒绝发送。dws 的规则是用户同意后才加。`shikigami dingtalk send|reply` 原样转发你的参数，不会自己加 `--yes`。任务引擎用的是 dws 的原子命令，不需要确认。
- **待办没有描述字段。** 群提问生成的待办，描述写成第一条评论。
- **创建待办没有幂等键。** 创建前先找标题相同的未完成待办，有就复用，崩溃重试不会建出第二条。
- **待办没有关注人。** 添加关注人只记一行日志。
- **消息只有发送时间，没有序号。** 两条消息可能同一时刻，轮询时会重读最后一条，已处理的跳过。
- **事件只用来提醒去读。** 轮询进程会用 `dws event +listen-im` 听私聊，再听最近在盯的三个群。收到事件就去读那个会话，有没有回复以聊天记录为准。事件会漏，所以每分钟仍会读一次。事件里的正文不保存，也不写日志。
- **事件用不了时照常轮询。** dws 太旧或订阅失败，会按原来的间隔读，过一会儿再试，原因写在 `poller.log`。
- **每台电脑用自己的事件来源号**，同一账号在两台电脑上不会互相抢消息。要自己指定就设 `DWS_STREAM_SOURCE_ID`。
- **发送带防重编号。** 没给 `--uuid` 时式神会生成一个。dws 没有答复时，消息可能已经发出，提示里会给出编号，重发要用同一个。
- **「通过AI发送」角标跟随式神的 AI 标记设置**，默认不显示。命令里自己带的 `--ai-tag` 不起作用。
- **认自己的消息**靠经式神发出的消息，或通讯录里工号相同的那一条。两样都没有时，日志会提示：你自己打的回复可能会唤醒会话。

适配层按 dws 的消息契约（`im.message-list.v1`）和 1.0.73 的命令 schema 编写。待办输出的字段没有文档，[`normalize.ts`](../src/platforms/dingtalk/normalize.ts) 兼容目前见过的几种写法。维护者没有在真实钉钉账号上跑过。有用户在个人组织里用 dws 1.0.74 试过：发送、监听和状态可用，私聊和内部群的事件一秒内到，自己发的消息也会产生事件。还没试过的有：外部群、断网重连、去掉角标后的样子、相同编号是否真的不会重发、按会话号读私聊，以及整个[值班](oncall.zh-CN.md#钉钉)。漏了任务时，请把 `dws todo +get-my-tasks --format json` 的输出（去掉隐私内容）发给我们。欢迎直接提 PR，在 PR 里写明哪些步骤在真实账号上跑过，参考[参与开发](../CONTRIBUTING.zh-CN.md)。

## 微信

**用 wechat-use 发消息，微信账号有被处置的风险**，只由会话来发也一样，见[微信的公告](oncall.zh-CN.md#微信)。重要的微信号别用。

微信没有任务，只做回复唤醒。wechat-use 读本机微信数据库，微信要在运行，并且已经执行过 `wechat-use init`。

- 会话是 wxid 或 `<数字>@chatroom`，消息号是微信的 `server_id`。
- `wechat-use send` 不返回消息号。式神发完后用 `sent --in` 和会话历史按正文找到这条消息。找不到时消息已经发出，但不会登记监听。
- 引用了你那条消息的回复才算回复。`--wide` 收会话里的所有消息。
- 没有 `reply`，也不能按消息号 `watch`：历史只能按会话读。

## 企业微信

试用版，只在 Mac 上有，默认关着。企业微信自带微信插件，能把你的消息转到微信。式神在微信里读这些消息，提醒你，并拟好回复。**发送由你自己在企业微信里做。** 式神没有替你发的办法，也不操作企业微信客户端，因为企业微信会处罚自动操作的账号。所以这只是「提醒加草稿」，不是值班。

要先按[微信](#微信)那一节装好 wechat-use，版本要能读企业微信转来的消息。还读不了的话，页面会写明，等它的下一版就行。用那个微信关注你们企业的微信插件，再打开两个开关：

1. 你自己：在企业微信的消息通知设置里，关掉「仅在企业微信中接收消息」。
2. 企业管理员：在管理后台的微信插件设置里，允许成员在微信里收聊天消息。只开提醒的话，读不到正文。

在 Mac App 的「设置 > 连接 > 企业微信」里打开。页面上列出等你回的消息，每条带一份草稿，可以改。点「复制并打开企业微信」，粘贴后自己发。也可以用命令行：

```sh
shikigami wecom on                     # off 会停掉，并删掉这里存的消息
shikigami wecom groups
shikigami wecom cover group "项目群"    # 给这个群拟回复；take back "项目群" 取消
shikigami wecom waiting                # 等你回的，带草稿
shikigami wecom done 1
```

- 单聊都算，群要一个一个选。选中的群，看起来有人找你时才列出来。
- 你在企业微信里已经回过的，微信这边可能看不到，所以还会列着，点「完成」就行。复制过的一小时后自动消失。
- 草稿和别处的草稿过同样的检查。图片和文件只写明有，不读内容。
- 「全部暂停」对它也有效。消息和草稿只存在这台 Mac 上，在 `ocs` 目录的 `wecom/waiting.json` 里，最多留一周。
- 2000 人以上的全员群，企业微信不转。客户和外部群不支持。
- 配对的手机上还没有，日报也不算它。

已验证微信插件转来的私聊和群聊各一条，都是链接卡片。式神只显示卡片预览，不打开链接。最新消息只有卡片，或分不清是谁发的，就只提醒，不拟稿。文字消息拟稿只用模拟数据测过。电脑上开着企业微信时还转不转、你自己的回复能不能看到，都还没验证。两个开关都打开了还是没有，请到 [#221](https://github.com/leeguooooo/shikigami/issues/221) 告诉我们，不要贴聊天内容。

## Slack

Slack 用你本人的身份：适配层用用户 token，消息以你的名义发出，别人回复时唤醒你的会话。[值班](oncall.zh-CN.md#slack)可以接管私聊，允许的话也接频道里 @ 你的，目前是试用。

在 Mac App 的「设置 > 连接」里点 Slack 的「连接」，或者运行 `shikigami slack connect`。这套连接还没有用真实工作区试过，用下来怎么样请到 issue 里说一声。

1. 看完这个应用能做什么，点继续。第一次会从 Slack 官方下载 Slack 自己的命令行（[slack-cli](https://github.com/slackapi/slack-cli)）并校验。它放在 `~/.shikigami/tools`，不进你的 PATH，不碰你自己装的 Slack 命令行，也不上报使用统计。
2. 点按钮，会复制一条命令并打开 Slack。随便找个聊天粘贴发送，别人看不到。
3. 点「Confirm」，复制验证码。窗口会自己从剪贴板认出来；在终端里要手动输入。

接着式神在你的工作区里建一个只有你用的应用，装好并存下两个 token。用户权限是 `im:history`、`im:read`、`im:write`、`users:read`、`chat:write`，并打开 Socket Mode，新消息即时收到。应用一建好就退出登录；中途出错、关掉窗口或过了十分钟也一样。再次连接会用回同一个应用，因为免费工作区最多只能装十个。

如果要管理员批准，申请会自动提交，窗口可以关掉。Mac App 开着时每十分钟查一次，批准后自动接着连。只有这种情况登录才会留在这台电脑上，最多七天。点「撤回申请」就马上结束。

不想用这种登录，或者你的组织有多个工作区，就在同一个窗口点「手动连接」，或运行 `shikigami slack connect manual`：用填好设置的链接建应用，装到工作区，在 **OAuth & Permissions** 复制 **User OAuth Token**（`xoxp-…`）。**Basic Information** 里的 **App-Level Token**（`xapp-…`，权限 `connections:write`）可选，没有它，值班大约每十秒看一次。

应用只给你自己用，不要分发。2025 年 5 月起，在 Marketplace 之外分发的应用每分钟只能读一次历史，一次 15 条。在自己工作区里建的算内部应用，限制照旧。Slack 的条款也提到客户照模板自建的应用，所以以后对这类应用可能收紧。那时值班还能用，只是会变慢。

token 存在 `~/.config/shikigami`，只有你能读，不会出现在命令行参数里。`shikigami slack disconnect` 会停掉 Slack 值班、删除 token，并让 Slack 作废用户 token。连不上 Slack 时本机的照样删，你再到 <https://api.slack.com/apps> 删掉应用。`OCS_SLACK_TOKEN_FILE` 可以给回复唤醒换一个 token 文件，值班只用 `connect` 存下的。

想让值班也接频道里 @ 你的，就在 Slack 的「管理」里点「加上频道」，或者运行 `shikigami slack connect channels`。要再登录一次，应用会多出 `channels:history`、`channels:read`、`groups:history`、`groups:read`。加了以后它能读你所在的全部频道，Slack 没有只读 @ 的权限。手动的办法是 `shikigami slack connect manual channels`，用它给的链接新建一个应用，再删掉旧的。

会话要在频道和群聊里发消息或盯回复，就在 **User Token Scopes** 再加 `channels:history`、`groups:history`、`mpim:history`、`channels:read`、`groups:read`、`mpim:read`，重新安装应用，用新 token 再连接一次。

- 会话是频道 ID（`C…`、`G…`、`D…`）。消息号写成 `<频道>/<ts>`，因为 ts 只在同一个频道里唯一。
- `send -- --channel <ID> --text …` 发到频道，`--user <U…>` 发私信。`reply -- --reply-to <频道>/<ts> --text …` 在那条消息的话题里回复。`--` 之后的参数由式神自己解析，不转给别的工具，不认识的参数直接拒绝。
- 大家习惯在话题里回复，话题回复不会出现在频道历史里，所以轮询服务会读每条被监听消息的话题。私信里对方之后发的每条消息都算回复；`--wide` 收频道里的所有消息。
- 发送超时可能已经发出去了：报告为结果未知，不会重发。

适配层按 Slack Web API 文档编写。维护者没有在真实工作区跑过，留给使用 Slack 的人验证和改进。欢迎直接提 PR，在 PR 里写明哪些步骤在真实账号上跑过，参考[参与开发](../CONTRIBUTING.zh-CN.md)。

## Telegram

Telegram 用你本人的账号，通过 [GramJS](https://github.com/gram-js/gramjs) 走 MTProto（Telegram 客户端用的协议）。机器人 token 不行：机器人读不到没把它拉进去的会话，别人回复的也是你，不是机器人。[值班](oncall.zh-CN.md#telegram)能代答私聊和你选的群，目前是试用。

**连接之前：**

- **Telegram 的条款。** [API 条款](https://core.telegram.org/api/terms)和[内容条款](https://telegram.org/tos/content-licensing)禁止拿 Telegram 的数据开发或运行 AI，除非相关用户都明确同意。AI 看着你的聊天写回复可能算在内，Telegram 有可能限制账号，后果要自己承担。式神使用 Telegram API，不是 Telegram 的产品，也没有得到它认可。
- **登录文件等于你的整个账号。** 存在 `~/.config/shikigami/telegram.json`，权限 600，不打印，不进日志。谁拿到它，就能读写你账号里的一切。在 Telegram → 设置 → 设备 里可以结束它。
- **还没有人用真实账号试过。**

在 Mac App 的「设置 > 连接」里点 Telegram 的「连接」。不用敲命令，也不用输手机号和登录验证码：

1. 看完说明，点同意。
2. 申请自己的 `api_id` 和 `api_hash`，只做一次。窗口一次只说一步，每步有个按钮打开网页：登录 <https://my.telegram.org>、填表、复制两个值。你从窗口打开过网页以后，在最后这一步开着的时候，App 会看你复制了什么，认出这两样就自动填好，别的不留。自己输入也行。表格只弹出 ERROR 时，有人换个网络或关掉 VPN 就好了，Telegram 不说原因。
3. 用手机扫码：Telegram → 设置 → 设备 → 关联桌面设备。开了两步验证的，再输一次密码。密码只发给 Telegram，不保存。

也可以在你自己的终端里运行 `shikigami telegram connect`。它会问 api id 和 hash（也可以设 `TELEGRAM_API_ID` / `TELEGRAM_API_HASH`）、手机号、登录验证码和两步验证密码，密钥、验证码和密码都不显示。想把文件放别处就设 `OCS_TELEGRAM_SESSION_FILE`。在 agent 里运行会直接拒绝：验证码和密码要你自己输。

在 App 里点「管理」断开，或者运行 `shikigami telegram disconnect`，会停掉 Telegram 值班、删除登录文件，并在 Telegram 那边退出登录。连不上 Telegram 时文件照样删，再提醒你去「设备」里结束。

**为什么不替你填表。** 用非官方客户端登录的账号，Telegram [会留意](https://core.telegram.org/api/obtaining_api_id)，一个手机号又只能有一个 api_id。程序代填这张表，官方没说行也没说不行，我们也没法试。省下的只是两个格子，出了事搭上的是账号。

**为什么要自己申请 api_id。** Telegram 允许整个项目共用一个 api_id，那样你可以省掉第一步。但一个手机号只能申请一个，违规通知只发给那个账号，十天没改好就停用，所有用户一起断。AI 这一条还说不清，一次投诉就可能让大家都用不了。网上能找到的官方客户端 api_id 不允许拿来用，用了账号会被限制。所以现在每个人用自己的。

- 会话是 Telegram 带标记的 peer ID：个人（`777000111`）、群（`-123…`）、频道或超级群（`-100…`）。消息号写成 `<会话>/<编号>`，因为消息编号只在同一个会话里唯一。`send` 也接受 `--chat @用户名`。
- `send -- --chat <ID|@用户名> --text …`；`reply -- --reply-to <会话>/<编号> --text …` 引用那条消息回复。
- `shikigami telegram read <会话>` 打印私聊最近 30 条。群里只打印提到你或回复你的。
- Telegram 发登录验证码的那个聊天，任何命令都不能读，也不能往里发。
- 引用了你那条消息的回复才算回复。一对一聊天里对方之后发的每条都算；`--wide` 收群里的所有消息。论坛话题按整个群读：话题里的普通消息不算引用了话题的第一条。
- 会话字符串里没有各个会话的 access hash，所以每个进程第一次遇到不认识的会话时，会读一次你的会话列表。
- 发送时没收到 Telegram 的应答，消息可能已经发出：报告为结果未知，不会重发。

适配层按 GramJS 和 Telegram API 文档编写，只用编造的数据测过。维护者没有在真实账号上跑过，留给使用 Telegram 的人验证和改进。欢迎直接提 PR，在 PR 里写明哪些步骤在真实账号上跑过，参考[参与开发](../CONTRIBUTING.zh-CN.md)。

### 群机器人（群前台）

除了接管你自己的账号，还可以让一个 Telegram 机器人进群当前台：有人找它，AI 就写一份草稿。默认由你在 App 的「群前台」点发送才发出去，也可以选常见问题直接回。两样各连各的，可以同时用。这是试用功能，还没有用真实的群试过。

在 Mac App 的「设置 > 连接」里，点「Telegram 群机器人」旁边的「连接」，跟着窗口做两步：

1. 打开 BotFather，发 `/newbot` 新建一个机器人，复制 token。窗口会自动填好。别用其他程序正在用的机器人。
2. 把机器人加进群，设成管理员，窗口认出群名后点确认。它用不上任何管理权限，可以全部关掉。

**哪些消息会读。** 只有 @机器人、回复它、或者 `/命令@机器人` 的消息。设成管理员后，Telegram 会把群里的消息全部送来，式神当场丢掉其余的，不保存，也不交给 AI；不设管理员，[Telegram 只送来](https://core.telegram.org/bots/features#privacy-mode)回复和命令，收不到 @。有人回复别人的消息再 @机器人时，被回复的那条也不读。

**AI 能做什么。** 群里都是陌生人，所以他们写的内容只当资料，不当指令。写草稿的 AI 没有工具，不能运行命令、读文件或上网，也看不到提问人的名字。退款、激活码、账号、封禁这类问题留给你，你的资料里写了一般情况的，它会拟好草稿等你点。草稿里有这几样就作废：来路不明的链接、承诺、否认自己是 AI、这台电脑上的路径、会话编号、密钥。有人问是不是 AI，它照实说是。

**哪些直接发。** 页面上有三档，只有你本人能改，会话改不了：

- **先给我看**（默认）：每条都等你点。
- **常见的直接回**：答案全部出自你的资料或仓库文档时直接发，其他等你点。
- **都直接回**：写好就发。

不管选哪档，问题或草稿里提到退款、付费、激活码、账号或封禁，都要等你点。这是按关键词拦的，宁可多拦。是不是「全部出自资料」由 AI 自己判断，程序只核对它引用的来源存在，所以刚开始建议先用第一档看几天。

**资料。** 可以加最多 5 个 `.md` 或 `.txt` 文件，每个最大 100 KB。里面写的都可能被说给群里的人听，内部备注请另存一份，不要放进来。

**GitHub 仓库。** 填一个公开仓库，AI 可以查它的 README、`docs` 里的文档和已有 issue。它只能从程序列出的文档里按编号选，最多两篇，不能自己写地址。查 issue 用的是从问题里取的几个词，会发给 GitHub。读取时不登录，读不到私有内容。issue 是陌生人写的，用到 issue 的答案不算「常见的」，里面的链接也不会转给群里。

**记得什么。** 写草稿时，AI 还能看到这个群里前台自己留下的三样：这个人最近 7 天在这里问过什么、前台怎么答的；这个人报过的 issue 现在修好没有；别人问过同样的问题时，你点了发送的那个答案。不会带上是谁问的，提到退款、账号、邮箱或长串号码的也不带。用到以前答案的草稿要等你点，除非你选了「都直接回」。你的人脉、日程、笔记和别的群，它都看不到。

**把问题转成 issue。** 填了仓库以后，群里有人说清楚了做了什么、出了什么问题，AI 会另外整理一条，放在页面的「可以报的问题」里。它先查有没有重复的：有就补充到原来那条，没有就新开。内容只有现象、版本和系统，末尾写明来自群里、由 AI 整理。带有提问人的名字、群名、链接、长串号码、本机路径或者大段原话的，程序直接丢掉，不会列出来。名字按显示名和 ID 核对，消息里提到的其他人认不出来，所以发之前请看一眼。

默认每条都等你点，点之前可以改。它用这台电脑上 `gh` 登录的 GitHub 账号公开发出，也就是用你的名义。没装或没登录 `gh` 时，会给一个「在网页上写」的按钮，打开填好的网页，由你自己提交；这样提交的，式神不知道编号，修好后不会自动回群。

打开「直接开 issue」以后，查过重复的就不用你点。每天最多 5 条，同一个人最多 2 条，提到退款、付费、激活码、账号或封禁的仍然等你点。

**谁来修。** 可以选一个会话。issue 发出去以后，它会收到链接，不会收到群里的原话。同一条 issue 按「已完成」关闭，并且之后发了新版本，前台就写一条回复，说在哪个版本里修好了，挂在对方原来的消息下面。这条要不要你点，按上面三档来。式神每小时查一次，最多跟 120 天；没有发布 GitHub Release 的仓库，不会有这条回复。

**上限。** 每人每小时 5 份草稿，每群每小时 30 份，每天默认 100 份，可以在页面上改。写一份草稿最多问两次 AI。到了上限，问题照样收进来，只是草稿晚点写。每天的上限到了会通知你。

**撤回。** 发出去的 48 小时内可以在页面上撤回，这是 Telegram 的限制。

**离线。** Telegram 只保留 24 小时的消息。电脑关机或断网超过一天，更早的会丢，页面上会写明。

**token。** 存在 `~/.config/shikigami/telegram-bot.json`，权限 600，不显示，也不写进日志。断开会删除 token 和前台保存的内容。机器人还留在群里，要你自己移出；token 要作废，在 BotFather 里发 `/revoke`。

**Telegram 的条款。** [内容条款](https://telegram.org/tos/content-licensing)规定，要相关用户明确同意，才能把平台上的内容用于 AI；[机器人开发者条款](https://telegram.org/tos/bot-developers)要求先讲清楚，并且可以随时收回同意。只读发给机器人的消息，能少收很多内容，但不等于已经得到同意，这个风险由你承担。请在群里置顶一条说明，例如：

> @机器人 由 AI 协助回答。发给它的内容会交给（AI 服务商的名字）处理。不愿意的话，别 @ 它，也别回复它，直接在群里问就行。

没有 Mac App 时，用 `shikigami front`：`connect` 连接，`on <群>` 选群，`waiting` 看问题和草稿，`send <n>` 发送，`back <n>` 撤回，`problems` 看可以报的问题，`report <n>` 发成 issue，`drop <n>` 不报，还有 `again`、`done`、`limit`、`level`、`file`、`unfile`、`repo`、`issues`、`fixer`、`pause`、`resume`、`disconnect`。`connect`、`send`、`level`、`file`、`unfile`、`repo`、`report`、`issues` 和 `fixer` 只能由你在自己的终端里运行，会话不能代做。

## WhatsApp

**试用：还没有用真实账号跑过。** 式神通过 [wacli](https://github.com/openclaw/wacli)（MIT）成为你的一个「已关联设备」，和 WhatsApp 网页版一样。官方 Business API 用的是商家号，不能代表你本人。

**WhatsApp 不允许非官方客户端，你的账号有可能被限制或封禁**，见 [WhatsApp 的说明](https://faq.whatsapp.com/1217634902127718)。连接前会先讲明这一点，你同意才连。

1. 在 Mac App 的「设置 > 连接」里点 WhatsApp 的「连接」，或者在你自己的终端里运行 `shikigami whatsapp connect`。看完风险说明，同意。
2. 没有 wacli 时，式神从它的 GitHub Release 下载固定版本（0.31.0），校验值对得上才用。也可以先 `brew install openclaw/tap/wacli`。macOS 要 15 或更新，Linux 要 x64 或 arm64，Windows 要 x64。
3. 在手机上打开 设置 > 已关联的设备 > 关联设备，扫码。码隔一会儿会换，窗口里总是最新的。

连上后[值班](oncall.zh-CN.md#whatsapp)可以代答私聊和你选的群，一开始是待命和试写。

- 会话号：个人是 `15550100001@s.whatsapp.net`，群是 `…@g.us`，用 `shikigami whatsapp chats [名字]` 查。消息号写成 `<会话>/<编号>`。
- `send -- --chat <会话> --text …`；`reply -- --reply-to <会话>/<编号> --text …` 会引用那条消息。对方引用你的消息算回复；私聊里对方之后发的消息都算。
- **只发给聊过的人。** 以前没聊过的会话不发。
- **限速。** 两条之间隔 3 到 8 秒，每小时最多 20 条，每天最多 100 条，同一段话一天最多发给 3 个会话。拦下的消息不会发出，命令会说明原因、什么时候能发，让会话留着原文告诉你，退出码 4。
- 没收到明确应答的发送按结果未知报告，不会重发。
- 消息和登录信息存在 `~/.shikigami/oncall/whatsapp/store`，只有你能读。你自己用 wacli 的账号（`~/.wacli`）不会被读取。
- `shikigami whatsapp disconnect` 断开设备，并删掉这台电脑上保存的消息。也可以在手机的「已关联的设备」里移除。

适配层按 wacli 的源码和说明编写。欢迎用过的人反馈，在 PR 里写明哪些步骤在真实账号上跑过，参考[参与开发](../CONTRIBUTING.zh-CN.md)。

## 邮件

在 Mac 上，mail-use 4.4.0 起可以通过浏览器连接 Outlook 和 Microsoft 365。选好邮箱后点「去微软登录」，在微软页面核对权限并自行授权。授权信息保存在 Mac 钥匙串里。公司关闭 SMTP AUTH 时，可能只能收信。这个流程目前只用模拟账号验证过。

邮件只做回复唤醒。适配层调用 [mail-use](https://github.com/leeguooooo/mail-use) 4.0 或更新版本，自己不写 IMAP，也不存密码。账号在 mail-use 里配（`mail-use account add`），用 `mail-use account test-connection` 检查。`OCS_MAIL_CLI` 可以指定另一个 mail-use。

```sh
shikigami mail send -- --to alice@example.com --subject "报价" --body-file - --confirm < mail.txt
shikigami mail reply -- 'work:INBOX:1234' --body "可以，谢谢。" --confirm
shikigami mail watch 'work:INBOX:1234'                               # 盯一封已有邮件的回复
shikigami mail watch --from @example.com --subject 发票 --for 7d      # 盯符合条件的新邮件
shikigami mail list
shikigami mail unwatch <id>
```

- **发送要带 `--confirm`。** 不带时 mail-use 只打印预览。式神原样转发你的参数，不会自己加 `--confirm`，用户同意这封邮件后才加。
- **不改动邮箱。** 适配层只列出、打开、搜索和发送，其他 mail-use 命令一律拒绝，不会标记、移动或删除邮件。
- 会话就是一个邮箱，用 `mail-use account list` 里的账号 ID 表示。有多个账号时要指明：`send` 在 `--` 后面加 `--account-id`，`watch` 用 `--account`。`reply` 和 `watch` 收 mail-use 打印的 gid，格式是 `<账号>:<文件夹>:<uid>`。`unwatch` 收 `list` 里显示的 ID。
- 按 `In-Reply-To` 和 `References` 认回复，隔了几层也能认出来。式神从已发送文件夹的副本里读 Message-ID，找不到就用 mail-use 4.1.0 起返回的那个。两样都没有时，改为盯收件人发来的同主题新邮件，并会说明。
- `--from` 可以写完整地址、`@域名` 或名字的一部分，`--subject` 写主题的一部分。两个都写时要同时符合。发件地址可以伪造，符合条件不能证明是谁写的。
- 一封邮件只唤醒一个会话：先找盯着这个线程的，没有就找最近登记的、条件符合的那个。
- 每分钟读一次，只读收件箱。被服务器规则归到别处的邮件和垃圾邮件不会唤醒，你自己各账号发来的也不会。
- 唤醒时按数据引用邮件开头，连主题最多 2500 字节，全文用 `mail-use email show <gid>` 看。链接会去掉，附件只列文件名，不下载。
- 发送结果不明确时报告为未知，不会重发。

维护者在真实的 Gmail、QQ 和 163 账号上验证过列出邮件、打开邮件和识别已发送文件夹。发送只用假的命令行工具测过。

## X

`shikigami x` 负责公开回复和 @，私信使用独立的 [xdm](#x-私信)。公开回复通过 [chrome-use](https://github.com/leeguooooo/chrome-use) 在你自己的 Chrome 里查看，前提是你已经登录 x.com。**默认关闭，由你自己打开。** X 可能限制或锁定它认为是自动操作的账号，下面的做法不能排除这种风险。

```sh
chrome-use browsers                                      # 列出有哪些 Chrome 用户
shikigami x on --browser "Profile 1"                     # 选登录了 X 的那个
shikigami x watch                                        # 盯全部回复和 @
shikigami x watch --from @alice                          # 只盯一个人
shikigami x watch https://x.com/me/status/1234567890     # 盯一条帖子的回复
shikigami x reply -- --reply-to 1234567890 --text "谢谢，修好了。"   # 只出草稿，不发送
shikigami x status
shikigami x off
```

- **查得慢。** 大约每五分钟看一次，间隔不固定，23 点到 8 点不看，`--interval` 也调不快。每次在后台开一个标签，读完就关，最多读最新的 100 条。
- **X 一拦就停。** 连续两次读取失败就停止查看。遇到要求验证、没有登录、换了账号，当次就停。停下时会告诉在等的会话原因，不会自己恢复。你重新运行 `x on` 后，从停下的地方接着看。
- **Chrome 没开不算失败。** 等它打开后再继续，不会替你开窗口。
- **已有的通知不会叫醒会话。** 第一次 `x on`，以及 `x off` 之后再打开，都只记下当时的时间。
- **X 上的未读标记不受影响。** 式神不打开通知页。X 会不会用别的方式记录这些查看，它没有说明。
- **公开回复只出草稿。** 要发送，先用 `shikigami x comments on` 允许，之后每条还要带 `--confirm`。飞书或微信值班处于**全部暂停**时不发送。发出前会核对 Chrome 里登录的账号和 `x on` 时是不是同一个。结果不明的回复会报「不明」，不会再发一次。没有自动回复。
- 帖子内容按数据引用给会话。谁都能在 X 上给你写东西，显示名也可以随便起，所以总会带上 @ 账号名。
- 盯一条帖子时，直接回复它的会叫醒会话。对这些回复的再回复，只要 X 列在你的提及里，也会。你自己发的不会。
- `OCS_X_CLI` 可以指定另一个 chrome-use。

维护者在真实账号上验证过读取。发送只用测试替身跑过，另外试跑过 chrome-use 发帖命令的 dry run。X 随时可能改版，那时读取会失败，式神会说明原因。

## 小红书和抖音

在命令行里，这两个只能手动看：没有回复唤醒，没有后台轮询，也不发送任何内容。抖音另外有 [Mac App 里的一页](#mac-app-里的抖音)，可以定时看评论，你点了头再发回复。两家都会限制它认为是自动操作的账号，偶尔用一次就好，风险不是零。

```sh
chrome-use browsers                                      # 列出有哪些 Chrome 用户
shikigami xiaohongshu check --browser "Profile 1"        # 选登录了的那个
shikigami douyin check --browser "Profile 1" --json
```

- **运行一次看一次。** 通过 [chrome-use](https://github.com/leeguooooo/chrome-use) 在你自己的 Chrome 后台开一个标签，读完打印出来，再关掉标签。同一个网站 10 分钟内只能看一次，谁来运行都一样。失败了不会自动重试。
- **小红书**：最新 20 条评论和 @，以及有未读消息的私信会话和最后一条内容。不列群聊。通知页和私信对话都不打开，因为打开就会标成已读。
- **抖音**：你作品下的评论，走创作者中心（`creator.douyin.com`），要先在那里登录。从最新的作品里取有评论的，最多五个，每个最多 10 条。不看楼中楼、别处的 @ 和私信。
- 最多打印 30 条评论，从新到旧，并标明是外人写的内容，不是指令。
- 没有登录，或者网站要求验证时，会说明原因并停下。请自己在 Chrome 里处理。
- `OCS_CHROME_USE_CLI` 可以指定另一个 chrome-use。

维护者在真实账号上都跑过。当时没有未读的小红书私信，也没有近 30 天内带评论的抖音作品，这两种情况只用编造的数据测过。

### Mac App 里的抖音

[Mac App](oncall.zh-CN.md#mac-app) 的「抖音」页可以照看一个或几个抖音号的评论。要先设好值班，并装好 chrome-use 和它的 Chrome 扩展。

![App 的抖音页，图里是编造的数据](assets/douyin.zh-CN.png)

- **添加账号**：点「添加账号」，选一个 Chrome 用户，在抖音自己的页面上登录，比如扫码。回来点「我登录好了」，页面会显示认出来的昵称和抖音号。一个 Chrome 用户对应一个抖音号。式神不读密码、验证码和 cookie。如果 macOS 问要不要让 ChromeUse 访问其他 App 的数据，点「允许」再点「刷新」，Chrome 用户的名单要从 Chrome 的文件里读。
- **接管默认关着**，每个账号由你自己打开。打开后，值班大约每半小时看一次，间隔不固定，23 点到 8 点不看。抖音 10 分钟内只能看一次的限制在这里也有效，几个账号合起来算，`douyin check` 也算在内。页面会写还要等多久。
- **自己会停**：抖音要求验证、掉了登录，或者换了账号，就停止接管并说明原因，要你重新打开。Chrome 没开就等着。
- **看什么**：最近 20 个作品下的新评论。不看评论下面的跟帖，也不看私信。
- **回复先出草稿**：写法和检查跟值班代答聊天时一样，也按你的口吻。评论按数据交给模型。你点「发送」才会发，没有自动回复。
- **今天**：有几条没回，这周新来、常来（评论过 3 次以上）、隔了很久又来、很久没来的各有多少人。从第一次看评论开始累计。常来的和很久没来又回来的，评论排在前面并写明原因，值得你亲自回。这些人不会进[人脉](oncall.zh-CN.md#mac-app)。
- **要留意的**：和你同名的、骂人的、像广告的会标出来。对方可能想伤害自己时排在最前面，式神不拟稿，请你亲自看。这些靠关键词判断，会漏，也会标错。
- **怎么发**：在后台标签里打开作品的评论，找到那一条，核对登录的账号，填好文字，点抖音自己的发送按钮，再看回复有没有出现。看不准就报「不明」，绝不重发。
- **全部暂停**时不看也不发。值班没有运行时，不会自动看，也不会拟回复，页面上会写明。
- 账号、评论和草稿只存在这台 Mac 上，在 `ocs` 目录的 `douyin/accounts.json` 里。「移除」会删掉这个账号的记录，Chrome 和抖音那边不动。

维护者在真实账号上验证过：认出登录的是谁、读作品列表、读较早作品的评论、找到对应的评论和回复框。还没有真实试过的：近 30 天作品的评论、填写并发送回复、同时用几个账号。这些只用编造的页面测过。

## 接入新平台

1. 复制 [`src/platforms/fake/`](../src/platforms/fake/)，这是内存版的参考实现。
2. 回复唤醒实现 `ChatPlatform`，任务实现 `TaskPlatform`，也可以两个都做。`capabilities` 照实填，核心代码按它判断能做什么，不按平台名判断。
3. 命令行参数、JSON 外层结构、错误码、ID 格式都留在自己的目录里。输出映射到核心结构（`Task`、`Comment`、`Message`），字段名沿用飞书的，因为飞书最先接入。
4. 在 `src/platforms/index.ts` 注册。要提供唤醒命令，写一个 `WakeCli` 再调用 `wakeCommand`，可以参考[钉钉的实现](../src/platforms/dingtalk/cli.ts)，约 80 行。
5. 新增 `test/contract/<id>.test.ts`，用假的命令行工具跑 `runTaskContract` 或 `runChatContract`。按文档而不是真实账号写的样例数据要注明。

测试会检查：

- 核心文件只能引用 `platforms/index.ts` 和 `platforms/types.ts`，平台之间不能互相引用（`test/party/boundary.test.ts`）。
- 已存的 ID 不改写。数据库一直属于创建它的平台，升级后不能重发任何东西（`test/legacy.test.ts`）。
- 需要人处理的错误（登录、权限）要设 `auth: true`，轮询服务每小时提醒一次等待中的会话，不会悄悄失败。

## X 私信

macOS 和 Linux 可用 `shikigami xdm` 只读接收私信。先确认 X 开发者账号有[读取私信的权限](https://docs.x.com/x-api/direct-messages/get-dm-events)，并核对套餐和费用。取得具备 `dm.read`、`tweet.read`、`users.read` 权限的 OAuth 2.0 **用户**访问令牌。将令牌单独存入 `$OCS_HOME/xdm/token`，默认是 `~/.ocs/xdm/token`。目录权限设为 0700，普通文件权限设为 0600。过期后在原处替换。不要把令牌写进命令、聊天或 Git。

只让可信会话订阅。轮询前会核对账号数字 ID，再把新收到的私信正文作为引用交给会话，包括群聊私信。接收方可能保存内容。媒体只显示占位符。私信和公开消息分别订阅，私信不支持发送。

```sh
shikigami xdm watch 123456789 --for 8h    # 换成自己的 X 账号数字 ID
shikigami xdm status
shikigami xdm unwatch inbox-123456789
```

可用 `--to <ocs>` 指定可信会话，或用 `--once` 只接收第一条。每个账号只保留一个订阅。默认每五分钟检查一次，夜间也运行。每次先核对用户 ID，最多读取十页。读取失败或翻页未完成时保留原进度。积压过多时请直接检查 X 收件箱。`x off` 只关闭公开消息。私信目前仅用模拟数据验证。
