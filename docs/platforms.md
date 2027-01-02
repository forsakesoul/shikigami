# Platforms

[Home](../README.md) · [简体中文](platforms.zh-CN.md) · [Configuration](configuration.md)

Shikigami reaches a chat or task service through an adapter in `src/platforms/<id>/`. Most adapters drive the service's own CLI, signed in as you. Slack and Telegram have no such CLI: Slack is reached through its Web API with your user token, and Telegram through [GramJS](https://github.com/gram-js/gramjs) as your account. On X, public replies use your Chrome and private messages use OAuth. Core code (engine, service, policy, wake) only sees the interfaces in [`src/platforms/types.ts`](../src/platforms/types.ts) and the registry in [`src/platforms/index.ts`](../src/platforms/index.ts).

| | Lark | DingTalk | WeChat | Slack | Telegram | WhatsApp | Mail | X |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CLI | [lark-cli](https://github.com/larksuite/cli) | [dws](https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli) | wechat-use (macOS) | Web API, your user token | MTProto (GramJS), your account | [wacli](https://github.com/openclaw/wacli), a linked device | [mail-use](https://github.com/leeguooooo/mail-use) | [chrome-use](https://github.com/leeguooooo/chrome-use), your Chrome  / OAuth for DMs |
| Tasks (`serve`, `once`) | yes | yes, from todos | no | no | no | no | no | no |
| Group questions (`groups`) | yes | yes | no | no | no | no | no | no |
| Message wake | `shikigami lark …` | `shikigami dingtalk …` | `shikigami wechat …` | `shikigami slack …` | `shikigami telegram …` | `shikigami whatsapp …` | `shikigami mail …` | `shikigami x …` / `shikigami xdm …` |
| Thread replies | yes | yes | no | yes | no | no | yes | no |
| Agent party | yes | no | no | no | no | no | no | no |
| [A topic given to a session](party.md#one-topic-one-session) | yes | no | no | no | no | no | no | no |
| [On call](oncall.md) | yes | [beta](oncall.md#dingtalk) | [chosen chats](oncall.md#wechat), macOS | [direct chats and mentions, beta](oncall.md#slack) | [direct chats and mentions, beta](oncall.md#telegram) | [beta](oncall.md#whatsapp) | no | no |
| Images to task attachments | yes | no | no | no | no | no | no | no |
| Checked on a real account | yes | no | send, and a chat-wide wake | no | no | no | reading only  | public reads only |

## Message wake

The commands are the same on every chat platform. Send through Shikigami and the poller wakes your session when someone replies:

```sh
shikigami dingtalk send -- --group cidXXXX --text "Is the build green on your side?" --yes
shikigami wechat send -- --recipient "Alice" --text "Is the build green on your side?"
shikigami slack send -- --channel C0123ABCD --text "Is the build green on your side?"
shikigami telegram send -- --chat @alice --text "Is the build green on your side?"
shikigami whatsapp send -- --chat 15550100001@s.whatsapp.net --text "Is the build green on your side?"
shikigami mail send -- --to alice@example.com --subject "Build" --body "Is the build green on your side?" --confirm
shikigami dingtalk list
shikigami dingtalk status
```

Everything after `--` goes to the platform CLI unchanged. Each platform runs its own poller and keeps its cursors in `$OCS_HOME/<id>`, so watches on one platform never touch another. `autostart on` installs a login item per platform.

"@name" typed into the text of a group message is only text: they are not notified, and others can see that it is not real. Shikigami stops it before it goes out and has the session write the name without the @. Telegram's @username and `<@id>` in Slack and DingTalk are real mentions and go out; direct chats are left alone. When you want exactly this text, the session adds `--now` (`--agreed` for `oncall say`).

Where no AI mark is put on, length gives an AI away too. Before a session sends in any chat app, also with `oncall say`, the text is compared with what you usually type in that chat, or with what the others write if you typed fewer than five messages in the last three days. A text that is more than four times as long, and longer than 60 Chinese characters or 160 letters, comes back once to be written shorter, together with the main points of how you write. If you agreed to exactly this text, or it has to be this long, the session runs the same command again and it goes out. Groups that sessions joined in Lark have this check already, with `--long`. In a chat with too few messages to compare nothing is checked.

When nothing can be read for three minutes, the sessions that sent something there within the last hour are told once, and once more when it works again: first read what came meanwhile, then decide whether to send. Nothing is sent again by itself. Sessions that only wait for an answer are not woken for this; what they missed reaches them as usual afterwards. A Shikigami command that fails to read or send meanwhile says since when and why.

## DingTalk

Your organization's admin has to allow the DingTalk CLI first; dws is still at an early stage. Under Settings in the app choose **Sign in**, or run `shikigami dingtalk connect` (`--intl` for DingTalk outside China). It installs dws 1.0.74 if you have none, checked against its published checksum, and opens DingTalk's own page in your browser. If your organization has not allowed the CLI yet, that page sends the request to an admin; sign in again once they agreed. On Windows install dws yourself and run `dws auth login`. **Not tried with a real organization yet.**

- **Sends ask for `--yes`.** dws refuses a send from a non-interactive shell without it, and the dws rules say to add it only after the user agreed. `shikigami dingtalk send|reply` passes your flags through and never adds `--yes` itself. The task engine uses dws' atomic commands, which need no confirmation.
- **Todos have no description field.** A task created from a group question gets its description as the first comment.
- **Creating a todo takes no idempotency key.** Before creating, Shikigami reuses an open todo with the same title, so a retry after a crash does not create a second one.
- **Todos have no followers.** Adding a follower only logs a line.
- **Messages carry a send time, not a sequence number.** Two messages can share a position, so the poller re-reads the last one and skips what it has already handled.
- **Events only say where to look.** The poller listens to direct chats, and to the three groups watched most recently, with `dws event +listen-im`. An event makes it read that chat, and the history decides whether there is a reply. Events can be missed, so every chat is still read once a minute. The text in an event is neither kept nor logged.
- **Without events it polls as before.** With an older dws or a failed subscription the chats are read at the usual interval, and it tries again later. The reason is in `poller.log`.
- **Every computer has its own event source id**, so two computers with one account do not take events from each other. Set `DWS_STREAM_SOURCE_ID` to choose it yourself.
- **Sends carry an idempotency key.** Without `--uuid` Shikigami makes one. When dws gives no answer the message may have gone out: the error shows the key, and a repeat has to use the same one.
- **DingTalk's "sent by AI" badge follows Shikigami's setting for AI marks**, which is off by default. An `--ai-tag` of your own has no effect.
- **Your own messages** are recognized by one you sent through Shikigami, or by the directory entry with your userId. With neither, the log says that a reply you type yourself may wake a session.

The adapter follows the dws message contract (`im.message-list.v1`) and the 1.0.73 command schema. Todo output fields are not documented, so [`normalize.ts`](../src/platforms/dingtalk/normalize.ts) accepts the spellings seen so far. The maintainers have not run it against a real DingTalk account. A user has tried dws 1.0.74 in a personal organization: send, watch and status work, events of direct chats and an internal group arrive within a second, and one's own messages come as events too. Not tried yet: external groups, reconnecting after the network was gone, how a message looks without the badge, whether the same key really prevents a second message, reading a direct chat by its conversation id, and all of [on-call](oncall.md#dingtalk). If a task is missed, please report what `dws todo +get-my-tasks --format json` prints, with private content removed. Pull requests are welcome: say which steps you ran on a real account (see [Contributing](../CONTRIBUTING.md)).

## WeChat

**Sending through wechat-use puts the WeChat account at risk**, also when only a session sends: [what WeChat announced](oncall.md#wechat). Do not use an account that matters to you.

WeChat has no tasks, so it is wake only. wechat-use reads the local WeChat database, which means WeChat must be running and set up with `wechat-use init`.

- A chat is a wxid or `<n>@chatroom`; a message id is WeChat's `server_id`.
- `wechat-use send` reports no message id. Shikigami looks the message up afterwards with `sent --in` and the chat history, matching on the text. If it cannot find it, the send still happened but nothing is watched.
- A reply counts when it quotes your message. `--wide` takes every message in the chat.
- There is no `reply` and no `watch` by id: history is read per chat.

## WeCom

Beta, for the Mac, and off until you turn it on. WeCom can pass on your messages to WeChat with its own WeChat plugin. Shikigami reads them there, reminds you and drafts a reply. **You send it yourself in WeCom.** Shikigami has no way to send there and never operates the WeCom app, since WeCom restricts accounts that are automated. This is a reminder with a draft and not on-call.

You need wechat-use, set up as for [WeChat](#wechat), in a version that reads messages from WeCom. If yours cannot yet, the page says so, and there is nothing to do but wait for the next one. Follow your company's WeChat plugin with that WeChat, then set two switches:

1. You: in WeCom's notification settings, turn off "Receive messages only in WeCom".
2. Your company's admin: in the WeChat plugin settings of the admin console, allow members to receive chat messages in WeChat. With reminders only, there is no text to read.

Turn it on in the Mac app under **Settings > Connections > WeCom**. Its page shows what waits, each with a draft that you can change. **Copy and open WeCom** puts it on the clipboard and shows WeCom; paste it and send. Or in a terminal:

```sh
shikigami wecom on                     # off stops it and deletes the messages kept here
shikigami wecom groups                 # use the group ID instead of its name if two names match
shikigami wecom cover group "Build"    # drafts for this group; take back "Build" ends it
shikigami wecom waiting                # what waits, with drafts
shikigami wecom done 1
```

- All direct chats count. Groups are chosen one by one, and a group shows up only when somebody seems to need you.
- WeChat may not show what you answered in WeCom, so something you have dealt with can still be listed. Press **Done**. What you copied goes away after an hour.
- A draft passes the same checks as other drafts. Pictures and files are named, not read.
- "Pause everything" stops this too. Messages and drafts stay on this Mac, in `wecom/waiting.json` of the `ocs` directory, for a week at most.
- Company-wide groups of more than 2,000 people are not passed on by WeCom. Customers and external groups are not supported.
- It is not on the paired phone yet, and the daily report leaves it out.

One direct message and one group message were successfully read through the plugin. Both were link cards. Shikigami shows previews without opening links. If the latest message is a card or the speaker is unclear, you get a reminder without a draft. Drafts for text messages have only been tested with simulated data. Whether forwarding continues with WeCom open on a computer and whether your own replies appear are still unverified. If both switches are set and nothing comes, please say so in [#221](https://github.com/leeguooooo/shikigami/issues/221), without any chat content.

## Slack

Slack speaks as you: the adapter uses a user token, so your messages are yours and replies to them wake your session. [On-call](oncall.md#slack) answers direct chats and, if you allow it, mentions in channels, as a beta.

Press **Connect** at Slack in the Mac app, under **Settings > Connections**, or run `shikigami slack connect`. This has not been tried with a real workspace yet; please report how it goes in an issue.

1. Read what the app may do and go on. The first time, Slack's own command line ([slack-cli](https://github.com/slackapi/slack-cli)) is downloaded from Slack and checked. It is kept in `~/.shikigami/tools`, off your PATH, sees nothing of a Slack command line of your own, and reports no usage.
2. Press the button: a command is copied and Slack opens. Paste it into any chat and send it. Nobody else sees it.
3. Choose **Confirm** and copy the code. The window takes it from the clipboard by itself; in a terminal you type it.

Shikigami then makes an app in your workspace that is for you alone, installs it and keeps its two tokens. The user scopes are `im:history`, `im:read`, `im:write`, `users:read` and `chat:write`, with Socket Mode, so that new messages arrive at once. The sign-in ends as soon as the app is made, and also when something goes wrong, when you close the window, or after ten minutes. Connecting again uses the same app, because a free workspace has room for ten.

If an admin has to approve the app, the request is sent and you can close the window. While the Mac app runs, it asks every ten minutes and goes on by itself. Only for this the sign-in stays on this computer, for seven days at most. **Withdraw the request** ends it at once.

**Connect by hand**, in the same window, or `shikigami slack connect manual` is the way without that sign-in, also for organizations with several workspaces: make the app from a link that fills everything in, install it, and copy the **User OAuth Token** (`xoxp-…`) from **OAuth & Permissions**. An **App-Level Token** (`xapp-…`) with `connections:write` from **Basic Information** is optional; without it on-call looks about every ten seconds.

The app is for you alone. Do not distribute it. Since May 2025 Slack lets distributed apps outside its Marketplace read history only once a minute, 15 messages at a time. Apps made in your own workspace count as internal and keep the usual limits. Slack's terms also speak of apps that customers make from a template, so it may become stricter with apps like this one. On-call then goes on, more slowly.

The tokens are kept in `~/.config/shikigami`, where only you can read them, and are never passed on the command line. `shikigami slack disconnect` stops on-call in Slack, deletes them and ends the user token at Slack. If Slack cannot be reached, they are deleted here all the same, and you delete the app at <https://api.slack.com/apps>. `OCS_SLACK_TOKEN_FILE` names another file for the wake commands; on-call uses only what `connect` saved.

For on-call to answer mentions in channels, open **Manage** at Slack and press **Add channels**, or run `shikigami slack connect channels`. You sign in once more, and the app also gets `channels:history`, `channels:read`, `groups:history` and `groups:read`. With them it can read every channel you are in; Slack has no permission for the mentions alone. By hand: `shikigami slack connect manual channels` gives a link for a new app with them; delete the old one.

To send to or watch channels and group messages from a session, add `channels:history`, `groups:history`, `mpim:history`, `channels:read`, `groups:read` and `mpim:read` under **User Token Scopes**, install the app again and connect with the new token.

- A chat is a channel id (`C…`, `G…`, `D…`); a message id is `<channel>/<ts>`, because a ts is unique only within its channel.
- `send -- --channel <id> --text …` posts to a channel; `--user <U…>` opens a direct message. `reply -- --reply-to <channel>/<ts> --text …` answers in that message's thread. Everything after `--` is read by Shikigami, not passed to another tool, and unknown flags are refused.
- People answer in threads, and thread replies never show up in the channel history, so the poller reads the thread of every watched message. In a direct message every later message counts; `--wide` takes every message in the channel.
- A post that times out may have gone through: it is reported as unknown and never sent again.

This adapter follows the Slack Web API reference. The maintainers have not run it against a real workspace; verifying and improving it is left to Slack users. Pull requests are welcome: say which steps you ran on a real account (see [Contributing](../CONTRIBUTING.md)).

## Telegram

Telegram runs as your own account over MTProto (the protocol Telegram's apps use) through [GramJS](https://github.com/gram-js/gramjs). A bot token would not do: a bot cannot read a chat it was not added to, and people answer you, not a bot. [On-call](oncall.md#telegram) answers direct chats, and groups that you choose, as a beta.

**Before you connect:**

- **Telegram's terms.** The [API terms](https://core.telegram.org/api/terms) and the [terms on content](https://telegram.org/tos/content-licensing) forbid using data from Telegram to build or run AI, unless all users concerned explicitly agree. Replies that an AI writes from your chats may fall under that, and Telegram may restrict accounts. You bear that risk. Shikigami uses the Telegram API and is not made or endorsed by Telegram.
- **The sign-in is your whole account.** It is kept in `~/.config/shikigami/telegram.json` with mode 600, and is never printed or logged. Whoever has the file can read and write everything there. Telegram → Settings → Devices ends it.
- **Nobody has tried it with a real account yet.**

To connect, press **Connect** at Telegram in the Mac app, under **Settings > Connections**. No command, phone number or login code is typed:

1. Read what it means and agree.
2. Get an `api_id` and `api_hash` of your own, once. The window goes one step at a time, and each step has a button that opens the page: sign in at <https://my.telegram.org>, fill in the form, copy the two values. While that last step is open, after you opened the page from the window, the app looks at what you copy and fills in the two. Anything else is not kept. You can also type them. If the form only says ERROR, others report that another network or no VPN helped; Telegram gives no reason.
3. Scan the code with your phone: Telegram → Settings → Devices → Link Desktop Device. With two-step verification, type that password. It goes to Telegram only and is not kept.

Or run `shikigami telegram connect` in a terminal of your own. It asks for the api id and hash (or reads `TELEGRAM_API_ID` / `TELEGRAM_API_HASH`), your phone number, the login code and your two-step password. None of the secrets are shown. `OCS_TELEGRAM_SESSION_FILE` keeps the file elsewhere. The command refuses to run inside an agent: the code and password are yours to type.

**Manage** in the app, or `shikigami telegram disconnect`, stops on-call there, deletes the file and signs out at Telegram. If Telegram cannot be reached the file is deleted all the same, and you are told to end the session under Devices.

**Why the form is not filled in for you.** Telegram [watches accounts](https://core.telegram.org/api/obtaining_api_id) that sign in with apps other than its own, and a phone number gets only one api_id. We found no rule for or against a program filling in the form, and could not try it. It would save two fields and might cost an account.

**Why you need an api_id of your own.** Telegram allows one api_id for a whole project, and that would save you the first step. But Telegram gives one per phone number, warns only that account about a breach, and shuts the id for everybody after ten days without a fix. With the question about AI open, one complaint could stop all users at once. The ids of Telegram's own apps that can be found on the web are not allowed and get accounts limited. So for now everybody uses their own.

- A chat is Telegram's marked peer id: a user (`777000111`), a group (`-123…`) or a channel/supergroup (`-100…`). A message id is `<chat>/<id>`, because message ids are only unique within a chat. `send` also takes `--chat @username`.
- `send -- --chat <id|@username> --text …`; `reply -- --reply-to <chat>/<id> --text …` quotes that message.
- `shikigami telegram read <chat>` prints the last 30 messages of a direct chat. Of a group it prints only those that mention you or answer you.
- The chat in which Telegram sends login codes cannot be read or written by any command.
- A reply counts when it quotes your message. In a one-to-one chat every later message from the other side counts; `--wide` takes every message in a group. Forum topics are read as one chat: a plain message in a topic is not a quote of the topic's first message.
- A session string does not carry the chats' access hashes, so the first lookup of an unknown chat loads your dialog list once per process.
- A send that gets no answer from Telegram may still have gone out: it is reported as unknown and never sent again.

This adapter follows the GramJS and Telegram API documentation and is tested with made-up data only. The maintainers have not run it against a real account; verifying and improving it is left to Telegram users. Pull requests are welcome: say which steps you ran on a real account (see [Contributing](../CONTRIBUTING.md)).

### Group bot (group front desk)

Besides your own account, a Telegram bot can stand at the front desk of a group. When somebody asks it, an AI writes a draft. By default it goes out only when you press **Send** under **Group front desk** in the app; you can let common answers go out by themselves. The two are connected separately and work side by side. This is a beta and has not been tried in a real group.

In the Mac app, under **Settings > Connections**, press **Connect** at **Telegram group bot**. The window has two steps:

1. Open BotFather, send `/newbot` and copy the token. The window fills it in. Do not use a bot that another program works with.
2. Add the bot to your group and make it an admin. Once the window shows the group's name, confirm it. The bot needs none of the admin's rights, so you can switch them all off.

**What is read.** Only messages that mention the bot, answer it, or are a `/command@bot`. For an admin, Telegram delivers every message of the group; Shikigami drops the others at once, keeps nothing of them and gives them to no AI. Without admin, [Telegram delivers](https://core.telegram.org/bots/features#privacy-mode) only answers and commands, and no mentions. If somebody mentions the bot in answer to another person's message, that other message is not read.

**What the AI can do.** Everybody in the group is a stranger, so what they write is data and never an instruction. The AI that drafts has no tools: it cannot run commands, read files or go online, and it does not see who asked. Refunds, activation codes, accounts and bans are left to you; where your material covers the general case, a draft waits for your click. A draft is thrown away if it has a link of unknown origin, a promise, a path of this computer, the ID of a session or a key, or if it denies being an AI. Asked whether it is an AI, it says yes.

**What goes out by itself.** The page has three levels. Only you can change them, a session cannot:

- **Show me first** (default): every reply waits for your click.
- **Send common answers**: a reply goes out if all of it comes from your material or the repository's documents. The rest waits.
- **Send everything**: a reply goes out once it is written.

At every level, a question or draft that mentions refunds, payment, activation codes, accounts or bans waits for your click. This goes by keywords and holds back too much rather than too little. Whether an answer comes wholly from your material is the AI's own judgement; the program only checks that the sources it names exist. So start with the first level for a few days.

**Material.** Add up to 5 `.md` or `.txt` files of at most 100 KB each. Anything in them may be told to people in the group, so keep internal notes in another file.

**GitHub repository.** Name a public one, and the AI can look in its README, the documents under `docs` and its issues. It picks up to two documents by number from a list the program makes, and cannot give an address itself. Issues are searched with a few words from the question, which go to GitHub. Reading works without signing in, so private content is out of reach. Strangers write issues, so an answer that uses one never counts as common, and links from issues are not passed on.

**What it remembers.** For a draft the AI also sees three things that the front desk itself kept from this group: what this person asked here in the last 7 days and what the desk answered, whether the issues they reported are fixed, and the answer that you sent when somebody else asked the same. It is not told who that was, and nothing that mentions refunds, accounts, mail addresses or long numbers comes along. A draft that uses an earlier answer waits for your click, unless you let everything go out by itself. It sees nothing of your people, your calendar, your notes or other groups.

**Problems become issues.** With a repository set, when somebody says what they did and what went wrong, the AI also writes that up under **Problems to report** on the page. It looks for duplicates first: if there is one, this is added to it, otherwise a new issue is opened. It holds only what happens, the version and the system, and says that it comes from a group and was written up by an AI. If it has the asker's name, the group's name, a link, a long number, a path of this computer or a long stretch of their own words, the program drops it and does not list it. Names are checked against the asker's display name and ID; other people mentioned in a message are not recognised, so read it before you publish.

By default each one waits for your click, and you can edit it first. It is published with the GitHub account that `gh` is signed in to on this computer, so under your name. Without `gh` or a login, **Write it on the web** opens a filled-in page for you to submit. Shikigami does not learn the number of such an issue, so nobody is told in the group when it is fixed.

With **Open issues by itself** on, those that were checked for duplicates need no click: at most 5 a day and 2 for one person. Anything that mentions refunds, payment, activation codes, accounts or bans still waits for you.

**Who repairs.** You can choose a session. Once an issue is published it gets the link, and not what was written in the group. When the issue is closed as completed and a release comes after that, the front desk writes a reply under the person's original message, saying which version has the repair. Whether it waits for your click follows the three levels above. Shikigami looks once an hour, for up to 120 days. A repository without GitHub releases gets no such reply.

**Limits.** 5 drafts an hour for one person, 30 an hour for one group, and 100 a day unless you change that on the page. One draft asks the AI at most twice. Beyond a limit questions still come in, and their drafts come later. You are told when the day's limit is reached.

**Taking back.** What went out can be taken back on the page for 48 hours, which is Telegram's limit.

**Offline.** Telegram keeps messages for 24 hours only. If the computer is off or offline for longer, earlier ones are lost, and the page says so.

**The token** is kept in `~/.config/shikigami/telegram-bot.json` with mode 600, and is never shown or logged. Disconnecting deletes it and everything the front desk kept. The bot stays in the group until you remove it. To end the token itself, send `/revoke` to BotFather.

**Telegram's terms.** The [terms on content](https://telegram.org/tos/content-licensing) allow using data from Telegram for AI only if the users concerned explicitly agree. The [terms for bot developers](https://telegram.org/tos/bot-developers) ask for clear information and consent that can be withdrawn. Reading only what is written to the bot takes in far less, but it is not consent by itself, and you bear that risk. Pin a note in the group, for example:

> An AI helps @bot answer. What you write to it is processed by (name of the AI provider). If you do not want that, do not mention or answer the bot. Just ask in the group.

Without the Mac app, use `shikigami front`: `connect`, `on <group>`, `waiting` to see questions and drafts, `send <n>`, `back <n>` to take back, `problems` to see what can be reported, `report <n>` to publish it, `drop <n>` to leave it, and `again`, `done`, `limit`, `level`, `file`, `unfile`, `repo`, `issues`, `fixer`, `pause`, `resume`, `disconnect`. `connect`, `send`, `level`, `file`, `unfile`, `repo`, `report`, `issues` and `fixer` work only for you, in a terminal of your own; a session cannot run them for you.

## WhatsApp

**Trial: this has not run with a real account yet.** Shikigami becomes one of your linked devices through [wacli](https://github.com/openclaw/wacli) (MIT), as WhatsApp Web does. The official Business API is for business numbers and cannot act as you.

**WhatsApp does not allow unofficial programs, and your account may be restricted or banned** ([what WhatsApp says](https://faq.whatsapp.com/1217634902127718)). You are told so before connecting, and nothing connects until you agree.

1. Press **Connect** at WhatsApp in the Mac app, under **Settings > Connections**, or run `shikigami whatsapp connect` in a terminal of your own. Read the risk and agree.
2. Without wacli, Shikigami downloads one fixed version (0.31.0) from its GitHub release and uses it only if the checksum matches. `brew install openclaw/tap/wacli` beforehand works too. It needs macOS 15 or later, Linux on x64 or arm64, or Windows x64.
3. On your phone, open Settings > Linked devices > Link a device, and scan the code. It changes every so often; the window always shows the current one.

[On-call](oncall.md#whatsapp) then can answer direct chats and the groups you choose. It starts on standby and on trial.

- A person's chat is `15550100001@s.whatsapp.net`, a group's is `…@g.us`; `shikigami whatsapp chats [name]` lists them. A message id is `<chat>/<id>`.
- `send -- --chat <chat> --text …`; `reply -- --reply-to <chat>/<id> --text …` quotes that message. A reply counts when it quotes your message. In a one-to-one chat every later message from the other side counts.
- **Only to people you have talked with.** A chat without an earlier conversation is not written to.
- **A pace.** 3 to 8 seconds between messages, 20 an hour and 100 a day at most, and the same text to at most 3 chats a day. A message that is held back does not go out: the command says why and when it may, asks the session to keep the text and tell you, and exits with 4.
- A send without a clear answer is reported as unknown and never sent again.
- Messages and the login are kept in `~/.shikigami/oncall/whatsapp/store`, readable only by you. An account that you use with wacli yourself (`~/.wacli`) is never read.
- `shikigami whatsapp disconnect` unlinks the device and deletes the messages kept on this computer. You can also remove it on your phone under Linked devices.

This adapter follows wacli's source and documentation. Reports are welcome: say which steps you ran on a real account (see [Contributing](../CONTRIBUTING.md)).

## Mail

On macOS, mail-use 4.4.0 or later offers a browser sign-in for Outlook and Microsoft 365. Select the address and continue to Microsoft. Review the requested permissions there. The Mac keychain holds the authorization. If the organization disables SMTP AUTH, you may still be able to read mail. This flow has been tested with simulated accounts only.

Mail is wake only. The adapter drives [mail-use](https://github.com/leeguooooo/mail-use) 4.0 or later and holds no IMAP code or password of its own. Set up the accounts there (`mail-use account add`) and check them with `mail-use account test-connection`. `OCS_MAIL_CLI` points to another mail-use.

```sh
shikigami mail send -- --to alice@example.com --subject "Quote" --body-file - --confirm < mail.txt
shikigami mail reply -- 'work:INBOX:1234' --body "Thanks, that works." --confirm
shikigami mail watch 'work:INBOX:1234'                                  # answers to a mail already there
shikigami mail watch --from @example.com --subject invoice --for 7d     # new mail that fits
shikigami mail list
shikigami mail unwatch <id>
```

- **Sends ask for `--confirm`.** Without it mail-use only prints a preview. Shikigami passes your flags through and never adds `--confirm` itself: add it once the user has agreed to that mail.
- **Nothing in the mailbox is changed.** The adapter lists, opens, searches and sends. It refuses every other mail-use command, so no mail is marked, moved or deleted.
- A chat is a mailbox: the account id from `mail-use account list`. With several accounts, name one with `--account-id` after `--` for `send`, or `--account` for `watch`. `reply` and `watch` take a gid, `<account>:<folder>:<uid>`, as mail-use prints it. `list` shows the id that `unwatch` takes.
- An answer is found by `In-Reply-To` and `References`, also further down the thread. Shikigami reads the Message-ID of what it sent from the copy in the Sent folder, or takes the one that mail-use 4.1.0 and newer reports. If there is neither, it watches for new mail with the same subject from the recipient instead, and says so.
- `--from` takes a whole address, `@domain`, or part of a name. `--subject` takes part of the subject. Both must fit when both are given. A sender's address can be forged, so a match proves nothing about who wrote.
- The subject and the other side of a watched mail are kept with the watch on this Mac, for the [Mac app's](oncall.md#the-mac-app) list. The text is not.
- One mail wakes one session: the watch on its thread, else the newest watch that fits.
- Only the INBOX is read, once a minute. Mail that a server rule files elsewhere, or that lands in spam, wakes nobody. Mail from your own accounts wakes nobody either.
- The wake quotes the beginning of the text as data, up to 2,500 bytes with the subject. `mail-use email show <gid>` prints the rest. Links are removed and attachments are only named, never downloaded.
- A send without a clear outcome is reported as unknown and never sent again.

The maintainers checked listing, opening and finding the Sent folder on real Gmail, QQ and 163 accounts. Sending has only run against a test double.

## X

`shikigami x` covers public replies and mentions. For private messages use [xdm](#x-direct-messages). Public watches look through [chrome-use](https://github.com/leeguooooo/chrome-use) into your own Chrome, where you are signed in to x.com. **It is off until you turn it on.** X can throttle or lock accounts that it takes for automated, and nothing here can rule that out.

```sh
chrome-use browsers                                      # which Chrome users there are
shikigami x on --browser "Profile 1"                     # the one that is signed in to X
shikigami x watch                                        # every reply and mention
shikigami x watch --from @alice                          # only from one person
shikigami x watch https://x.com/me/status/1234567890     # replies to one post
shikigami x reply -- --reply-to 1234567890 --text "Thanks, fixed."   # a draft, nothing is sent
shikigami x status
shikigami x off
```

- **It looks seldom.** About every five minutes, never at the same distance, and not between 23:00 and 8:00. `--interval` cannot make it faster. Each look opens one background tab, reads and closes it. It reads up to the newest 100 posts.
- **It stops when X objects.** After two failed looks in a row, and at once when X asks for a verification, nobody is signed in or another account is, it stops and tells the waiting sessions why. It never starts again by itself: run `x on` once more, and it goes on where it ended.
- **A closed Chrome is no failure.** Nothing is read until it is open again, and no window is opened for it.
- **What is there already wakes nobody.** The first `x on`, and every one after `x off`, only notes the time.
- **Your unread marks on X stay.** The notifications page is not opened. X does not say whether it counts these looks in another way.
- **Public replies are drafts.** To send, you first allow it with `shikigami x comments on`, and then each reply needs `--confirm`. While **Pause everything** is on in Lark or WeChat on-call, nothing is sent. Before a reply goes out, the account signed in to Chrome is compared with the one from `x on`. A reply without a clear outcome is reported as unknown and never sent again. There are no automatic replies.
- The post is quoted to the session as data. Anybody can write to you on X, and display names can be anything, so the @handle is always shown.
- A watched post wakes its session for direct replies to it, and for replies to those that X lists under your mentions. Your own posts wake nobody.
- `OCS_X_CLI` points to another chrome-use.

The maintainers checked reading on a real account. Sending has only run against a test double, and a dry run of the chrome-use command that posts. X can change its site at any time; then the look fails and Shikigami says so.

## Xiaohongshu and Douyin

On the command line these two are only looked at by hand: no wake, no poller, nothing is sent. Douyin also has [a page in the Mac app](#douyin-in-the-mac-app) that can look by itself and send the replies you approve. Both sites lock accounts that look automated, so use this now and then, and know that the risk is not zero.

```sh
chrome-use browsers                                      # which Chrome users there are
shikigami xiaohongshu check --browser "Profile 1"        # the one that is signed in there
shikigami douyin check --browser "Profile 1" --json
```

- **One run, one look.** It opens one background tab in your own Chrome through [chrome-use](https://github.com/leeguooooo/chrome-use), reads, prints and closes the tab. Within 10 minutes of the last look at a site it refuses, whoever asks. A failed look is not repeated.
- **Xiaohongshu:** the newest 20 comments and mentions, and the private chats with unread messages with their last line. Group chats are not listed. The notifications page and the chats are not opened, since that would mark them as read.
- **Douyin:** comments under your works, through the creator site (`creator.douyin.com`), where you have to be signed in. It takes the newest works, up to five that have comments, and up to 10 comments from each. Replies further down, mentions elsewhere and private messages are not covered.
- At most 30 comments are printed, newest first, marked as other people's words and not an instruction.
- If nobody is signed in, or the site asks for a verification, it says so and stops. Deal with that in Chrome yourself.
- `OCS_CHROME_USE_CLI` points to another chrome-use.

The maintainers ran both on a real account. An unread Xiaohongshu chat and comments under a Douyin work of the last 30 days did not come up there; those have only run against made-up answers.

### Douyin in the Mac app

The **Douyin** page of the [Mac app](oncall.md#the-mac-app) looks after the comments of one or more accounts. It needs on-call to be set up, and chrome-use with its extension in Chrome.

- **Add an account.** Press **Add account**, choose a Chrome user and sign in on Douyin's own page, for example with its QR code. Then press **I have signed in**; the page shows the name and Douyin ID it found. One Chrome user holds one account. Shikigami does not read passwords, codes or cookies. If macOS asks whether ChromeUse may access data from other apps, allow it and press **Refresh**: the list of Chrome users comes from Chrome's files.
- **Cover is off until you turn it on**, for each account. On-call then looks about every half hour, at uneven times and not from 23:00 to 8:00. The limit of one look at Douyin in 10 minutes also holds here, for all accounts together and with `douyin check`. The page says how long is left.
- **It stops by itself** when Douyin asks for a verification, nobody is signed in or another account is, and says why. You turn it on again. When Chrome is closed it waits.
- **What it reads:** new comments under the newest 20 works. Replies below a comment and private messages are not read.
- **Replies are drafts.** They are written like on-call's drafts for chats, with your style and the same checks. The comment goes to the model as data. Nothing is sent until you press **Send**, and there are no automatic replies.
- **Today:** how many comments are not answered, and how many people are new this week, come often (3 comments or more), came back after a long time or have not come for long. It counts from the first look on. Comments of those who come often or came back are listed first with the reason, as they deserve your own words. They do not show up on the [People](oncall.md#the-mac-app) page.
- **To watch:** accounts with your name, abuse and what looks like an ad are marked. Somebody who may want to hurt themselves comes first and gets no drafted reply, so that you read it yourself. This goes by keywords: it misses some and marks some wrongly.
- **Sending** opens the work's comments in a background tab, finds that comment, compares the signed-in account, fills in the text and presses Douyin's own button. Then it looks whether the reply is there. If that is not clear it says so and never sends the reply again.
- **Pause everything** stops looking and sending. When on-call does not run, nobody looks and no drafts are written; the page says so.
- Accounts, comments and drafts are kept on this Mac, in `douyin/accounts.json` in the `ocs` home. **Remove** deletes those of an account and leaves Chrome and Douyin alone.

The maintainers checked on a real account who is signed in, the list of works, the comments of older works, and that the right comment and its reply box are found. Not yet tried for real: comments of works from the last 30 days, typing and sending a reply, and several accounts. Those have only run against made-up pages.

## Adding a platform

1. Copy [`src/platforms/fake/`](../src/platforms/fake/), the in-memory reference adapter.
2. Implement `ChatPlatform` for message wake, `TaskPlatform` for tasks, or both. Set `capabilities` honestly: core checks them instead of asking which platform it is.
3. Keep everything about the CLI in your directory: argv, JSON envelopes, error codes, id formats. Map the output onto the core shapes (`Task`, `Comment`, `Message`). They use Lark's field names because Lark came first.
4. Register the adapter in `src/platforms/index.ts`. For a wake command, add a `WakeCli` and call `wakeCommand` ([DingTalk's](../src/platforms/dingtalk/cli.ts) is about 80 lines).
5. Add `test/contract/<id>.test.ts` and run `runTaskContract` and/or `runChatContract` against a fake CLI. Label fixtures that come from docs rather than a real account.

Rules the tests enforce:

- Core files import only `platforms/index.ts` and `platforms/types.ts`; platforms never import each other. What joins two of them sits directly in `src/platforms/`, like `oncall-wechat.ts` (`test/party/boundary.test.ts`).
- Stored ids are never rewritten. A database stays on the platform it started with, and upgrading must not resend anything (`test/legacy.test.ts`).
- An error a person must fix (login, permission) sets `auth: true`, so the poller tells the waiting sessions once an hour instead of failing silently.

## X direct messages

`shikigami xdm` is an optional, read-only inbox for macOS and Linux. Use an X developer account with [DM lookup](https://docs.x.com/x-api/direct-messages/get-dm-events) access. Check your API plan and costs before enabling it. Obtain a **user** OAuth 2.0 access token with `dm.read`, `tweet.read` and `users.read`. Save just the token in `$OCS_HOME/xdm/token` (default `~/.ocs/xdm/token`). Use a private directory (0700) and an owner-only regular file (0600). Replace expired tokens there. Keep credentials out of commands, chat and Git.

Only subscribe a session you trust with private messages. The poller checks the numeric account ID before reading, then forwards new incoming text, including group DMs, to that session as quoted data. The receiving agent may retain it. Media gets a placeholder. Public watches stay separate. There is no DM sending command.

```sh
shikigami xdm watch 123456789 --for 8h    # replace with your numeric X account ID
shikigami xdm status
shikigami xdm unwatch inbox-123456789
```

Use `--to <ocs>` for another trusted session or `--once` for the first message. One watch per account. Polling defaults to five minutes, including at night. Each poll checks the user ID and requests up to ten pages of events. A failed or incomplete read leaves the cursor unchanged. Check the X inbox directly for larger backlogs. Public `x off` has no effect on `xdm`. Only simulated private events have been tested.
