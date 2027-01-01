# Guide

[Home](../README.md) · [简体中文](guide.zh-CN.md) · [On call](oncall.md) · [Configuration](configuration.md) · [Operations](operations.md)

<p align="center">
  <img src="assets/handoff.png" width="100%" alt="A paper plane passes from a human hand at sunrise to a fox spirit under the stars">
</p>

**Covers for you whenever something comes up.** It works from your own accounts and picks up what you were doing. Say a word, and it steps aside.

Shikigami is an open source AI secretary that runs on your own computer. While you are away, it answers Lark (Feishu) and WeChat from your own accounts, carries on with your work in Claude Code or Codex, and asks you when you have to decide. DingTalk, Slack, Telegram and WhatsApp connect too, as a trial. It is not related to the desktop companions and the Steam app of the same name.

A teammate messages you at 2 a.m. “Login is returning 500 again.” If the request ID is missing, a useful reply is “Can you send the request ID?” If they follow up with “Found it, wrong environment,” the best reply is silence.

**Try one conversation first.** After [setup](#installing-and-updating), pick one test chat in the app. With Lark you can also send `Shikigami` to yourself and pick it in the menu. If you set up in the app, each chat app starts on trial: drafts are shown and nothing is sent until you choose **Answer for real**. **Try one now**, at the last step of the set-up, writes a draft for a message you already have and only shows it to you. Or ask a teammate to send a question and look at the draft. Once it answers for real, write in that chat yourself to take over: it keeps quiet until five minutes after your last message, then goes on. To keep the chat to yourself, pause it. A reply that is already on its way can still arrive. Check the [controls](#controls-and-safety) before you add a group or all chats.

## You and it, interchangeably

You go into a meeting, to bed or on to something else, and Shikigami steps in. When you come back, you carry on from where it stopped.

- **Your own accounts.** It answers Lark, WeChat, DingTalk, Slack, Telegram and WhatsApp, whichever you connect, from the account you are signed in to. There is no bot to add to a group, and colleagues keep writing to you where they always do.
- **You keep working the way you do.** Chats stay in the app they are in, code stays in Claude Code or Codex. When a colleague answers in the group, the coding session that asked wakes up and carries on with its context.
- **Handing over and taking back are quick.** Press Cover in the app, or run `shikigami oncall cover Alex`. With Lark, sending yourself `Shikigami cover Alex` does it too. Say something in that chat, and it steps aside for five minutes. Pause the chat to keep it to yourself.
- **You can see it work.** With [Rex](oncall.md), a chat you hand over is a tab. Open it to see what is going on, or type into it. On-call also runs without Rex.
- **It learns how you write and who does what.** Drafts follow [your chat style](configuration.md#chat-style). It learns [duties](oncall.md#who-does-what) from chats only if you turn that on, and uses only what you confirmed. You can also [let a Skill of yours set the voice of replies](configuration.md#a-skill-as-your-voice).
- **Light to run.** One program on your own computer. It brings no model: replies and code are written by the AI tools you already have.

> [!NOTE]
> **Developer preview.** Start in shadow mode with one test task. Task dispatch requires a configured worker. On-call chat coverage is separate and sends real messages when activated. Try a [two-account drill](oncall.md#rehearse-with-a-second-account) first.

## On call around the clock

Let Shikigami answer from your own account while you are asleep, in a meeting or off work. It runs on one Mac that stays awake and needs no second account. You do not need Lark: any one chat app that you use is enough. Connecting Lark creates an app there that only you use: you agree twice in the browser.

**Without Lark**, choose chats in the Mac app, or run `shikigami oncall cover Alex`, `shikigami oncall status` and `shikigami oncall take back` in a terminal.

**With Lark**, send yourself `Shikigami` and tap a reaction below the menu: ☕ for a person, 🎉 for a group, 🔥 for all chats, then ✅ to confirm. Or send one line:

| Send to yourself | Result |
| --- | --- |
| `Shikigami cover Alex` | Answers your direct chat with Alex |
| `Shikigami cover group Login QA` | Answers in that group |
| `Shikigami cover all` | Answers across Lark, including new chats |
| `Shikigami status` | Shows who is covered and what is waiting for you |
| `Shikigami take back` | Stops everywhere and sends a handoff report |

- **It looks at what was waiting.** Handing over one person or group opens a session in Rex. It checks the messages you had not answered and drafts replies for you to approve.
- **Step in at any time.** Speak in a chat and on-call keeps quiet there for five minutes after your last message, then goes on. A draft that has not been sent is cancelled. To keep the chat to yourself, pause it.
- **It stops when unsure.** It can leave a message unanswered. If it cannot handle a message or confirm delivery, it pauses that chat until you look.
- **Groups keep their agent.** A group followed by a coding session is still answered by that session. With all chats covered, on-call steps in if the session goes offline. Once it has been closed for about half an hour, Shikigami asks whether to choose another.
- **The state is visible.** In Rex, the tab of a session that follows a group shows 🟢 following, 🔴 cut off or ⚪ no longer following. The on-call tab shows the service state and recent replies.

**WeChat may penalise your account.** It reportedly announced on December 3, 2026 that automatic replies and running several WeChats count as banned tools. Shikigami does both there, so do not use a WeChat account that matters to you: [more on this](oncall.md#wechat).

On-call runs on macOS, and as a trial version on [Linux](oncall.md#linux) and [Windows](oncall.md#windows). On Windows, nobody has tried Slack, Telegram and DingTalk yet. Windows x64 supports WhatsApp in the terminal. WeChat is unavailable on Windows. Besides Lark it answers [WeChat chats](oncall.md#wechat) that you choose, chats in [DingTalk](oncall.md#dingtalk), direct chats in [Slack](oncall.md#slack), and direct chats and chosen groups in [Telegram](oncall.md#telegram) and [WhatsApp](oncall.md#whatsapp), these four as a beta. You do not need Lark for these. It stops while the Mac sleeps, is offline or has an expired login. See the [on-call guide](oncall.md) for setup and limits.

If the client and backend teams need to debug together, [join an existing Lark group](party.md) or create one. Running this command creates a private group and invites the people listed.

```sh
shikigami lark party new "Login API returns 500" --with client@example.com,backend@example.com
```

## A handoff in practice

You start investigating a login failure before leaving for the evening. Later, you want to see what the agent has found.

| When | What you do | What stays in place |
| --- | --- | --- |
| Before leaving | Confirm a query in a task comment | The task, project and scope of your approval |
| During a run | Use `runs --active`, then `attend` in Rex or `attend --here` in a terminal | The same process, run ID and working directory |
| When stepping away | Detach with `background` | The worker continues running |
| When returning | Review the result and any pending decisions | Evidence and prior results for a follow-up turn |

```sh
shikigami runs
shikigami attend "$RUN_ID"
shikigami background "$RUN_ID"
```

Set `RUN_ID` to the ID of an active run. The Rex console supports pause, continue, detach and cancel. Host permission prompts still require your attention.

Use the [Orca sidebar](../integrations/orca/) or run `shikigami attend "$RUN_ID" --here` in any local terminal with the updated worker. Type `pause`, `continue` or `detach`. Taking over replaces the previous console. Detaching clears a pause and keeps the task running. Set `"attendVia": "here"` in the controller config to make this the default for CLI calls. Use `--rex` to override it. To start tasks without opening Rex, set `"via": "headless"` in the worker settings.

## Architecture

[![Shikigami architecture. Tasks from Lark or DingTalk pass through a platform adapter, authorization and scheduling to OCS. Rex controls the same run. Verified results return through an outbox, while one reply poller per chat platform wakes the original session.](assets/architecture.svg)](assets/architecture.svg)

**Two paths share one signed-in identity.** The task controller schedules new work and checks the result. The reply poller wakes an existing session with `ocs dm`. It keeps its own cursors under `$OCS_HOME/<platform>`, separate from the task database.

- **Platforms handle conversation.** Each one is an adapter over the platform's own CLI, signed in as you: [lark-cli](https://github.com/larksuite/cli) for Lark, [dws](https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli) for DingTalk, wechat-use for WeChat, Slack's Web API with your own user token, Telegram's MTProto as your account, [wacli](https://github.com/openclaw/wacli) for WhatsApp, mail-use for mail, chrome-use for public replies on X, and the [X API for incoming private messages](platforms.md#x-direct-messages). Lark's command line works through an app of your own, which it creates when you connect.
- **Shikigami tracks the handoff.** Local SQLite records events, approvals, runs, outgoing messages and audit history. After a restart, the controller checks each run by ID and holds uncertain work for review.
- **[Open Cross Session](https://github.com/leeguooooo/open-cross-session) (OCS) manages execution.** Check `ocs capabilities` for managed runs and available hosts such as Codex, Claude Code and Pi. The bundled isolated worker targets macOS.

## Better with Rex

[Rex](https://www.superlogical.com/rex) is a terminal, and the sessions Shikigami opens for you are in its tabs. Chats are answered without it too. With it:

- **Each person or group you hand over gets a tab.** The session first goes through what you had not answered, looks things up, and drafts replies for you to approve. Open the tab to see how far it is, and type to step in.
- **The tab shows the state**: 🟢 following, 🟡 paused, 🔴 cut off, ⚪️ no longer following. One more tab is for on-call: who is covered and what was answered last.
- **Closed is not lost.** A closed session opens again with the same conversation. Claude Code sessions that only wait can also be [put away](sessions.md#put-away) until a message comes.

The Mac app can install it along with Shikigami the first time you press Start. Or run:

```sh
brew install --cask rex-app        # or: shikigami recommend install rex
```

Rex is free and made by Superlogical, not by us. It needs Apple silicon and macOS 15 or later. On other computers leave it out: you only miss the things above.

## Installing and updating

On macOS or Linux the installer downloads a matching binary from [GitHub Releases](https://github.com/leeguooooo/shikigami/releases), verifies SHA-256 and creates the `shiki` alias if the name is available.

```sh
curl -fsSL https://shikigami.leeguoo.com/install.sh | sh
```

If that address does not answer, the same script is on GitHub: `curl -fsSL https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.sh | sh`

On a Mac it also brings the [Mac app](../app/README.md) and opens it: press Start, and the app goes through the rest with you. Set `SHIKIGAMI_INSTALL_APP=0` to leave the app out. You can also begin with the app alone: it installs the command.

The installer also puts a [skill](../skills/shikigami/SKILL.md) into Claude Code, Codex and Pi if they are on this computer, and `shikigami upgrade` keeps it current. Open a new session and say what you need, for example “follow this Lark group” or “who is covered right now?”. You do not have to learn the commands. `shikigami skill uninstall` removes it, and `SHIKIGAMI_INSTALL_SKILL=0` leaves it out.

Windows x64 (PowerShell). Reopen the terminal after installation.

```powershell
irm https://shikigami.leeguoo.com/install.ps1 | iex
```

If that address does not answer, the same script is on GitHub: `irm https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.ps1 | iex`

**With [Homebrew](https://brew.sh)**, if you keep your programs there. On Linux run `brew install leeguooooo/tap/shikigami`; on a Mac this brings the command and the app:

```sh
brew install --adopt leeguooooo/tap/shikigami leeguooooo/tap/shikigami-app
```

Then open Shikigami and press Start. The first installation can stand still without a message; [what to do then, and how updates work](oncall.md#homebrew). If you installed Shikigami in another way, you can move to Homebrew later: press Switch under Settings > General. Settings and covered chats stay.

To find a closed Claude Code or Codex session and carry on with it, see [Go back to a session](sessions.md).


To find what was settled, with whom and in which session, see [What Shikigami remembers](memory.md).

For [on-call coverage](oncall.md) on macOS or [Windows](oncall.md#windows), use v0.4.0 or later for automatic group fallback. With OCS, Lark CLI and [an AI you have](oncall.md) (Codex, Claude Code, OpenCode, Pi or a local one) ready, run `shikigami oncall install` from a trusted Git checkout. On Windows any directory will do. Without Lark, run `shikigami oncall prepare` instead. Send yourself `Shikigami` to open the menu. Coverage starts only when you select a scope.

Shikigami keeps itself current. While you use it or one of its services runs, it looks for a new version about once an hour and installs it when nothing is being written or sent. Computers take their turn within three hours of a release, so that a bad one can still be stopped. Running services move to it, and the chats that are looked after stay the same. `shikigami upgrade --auto off` turns this off, as does the switch in the Mac app. To play it safe, run `shikigami upgrade --auto steady`, or choose **Play it safe** under Settings > General > When to update: only versions that have been out for three days and were not taken back are installed, and repairs of serious problems at once. `--auto on` goes back. Homebrew has the newest version only, so a command from there waits until that one is three days old, and for seven days at the most. After an update the app reopens by itself while you do not use it, unless you turn off **Reopen by itself afterwards**. `shikigami upgrade` updates at once, and `--check` only looks: it says how far behind you are and what the newer versions bring. Where updates are off, pinned by Homebrew or keep failing, your session hears once what is new, and after a week the on-call service and the app say it once too. If GitHub does not answer, the newest version is asked from shikigami.leeguoo.com; if nothing answers for two days, you are told that too. In CI, with `SHIKIGAMI_NO_UPDATE_CHECK=1` and from source nothing is updated. Versions before 0.2.0 have no `upgrade`: rerun the installer once. The other tools you installed are kept current by the [use manager](https://github.com/leeguooooo/plugins/blob/main/docs/use-manager.md).

Already using `ocs lark`? [Move the poller](lark.md#migrate-from-ocs-lark) while keeping your existing watches and group memberships.

| Goal | Guide |
| --- | --- |
| Poll one task without sending replies | [Shadow mode](configuration.md#shadow-mode) |
| Have Lark answered while you are away | [On call](oncall.md) |
| Let a colleague decide for a group or a project | [Let somebody else decide](delegates.md) |
| Hand a complex job to a program you installed | [Plugins](plugins.md) |
| Have somebody asked later, and hear the answer | [Follow-ups](oncall.md#follow-ups-ask-somebody-later) |
| Wake a session when a colleague replies | [Lark messages](lark.md) · [DingTalk, WeChat, Slack, Telegram, WhatsApp, mail and X](platforms.md#message-wake) |
| Look at Xiaohongshu or Douyin comments once, by hand | [Xiaohongshu and Douyin](platforms.md#xiaohongshu-and-douyin) |
| Give a direct chat to a session of its own | [Hand a chat over](handoff.md) |
| Run tasks from DingTalk todos | [Platforms](platforms.md#dingtalk) |
| Add another chat or task platform | [Writing a platform](platforms.md#adding-a-platform) |
| Follow mentions and replies in a support group | [Group collaboration](party.md) |
| Configure a worker and review permissions | [Execution boundaries](configuration.md#execution-boundaries) |
| Recover after an interruption or verify a shutdown | [Operations](operations.md#recovery-and-shutdown) |

<details>
<summary>Run from source with Bun</summary>

```sh
git clone https://github.com/leeguooooo/shikigami.git
cd shikigami
bun install --frozen-lockfile --ignore-scripts
bun src/cli.ts help
```

</details>

## Controls and safety

| Command | Purpose |
| --- | --- |
| `shikigami doctor` | Say why on-call does not answer and what helps. With a task worker set up: check account, task access and worker readiness |
| `shikigami status` | Inspect service health, queue, active runs and circuit breakers |
| `shikigami pause` / `resume` | Suspend or resume new dispatches |
| `shikigami cancel <run-id>` | Cancel one run |
| `shikigami stop-all` | Pause dispatch and check each active process group |
| `shikigami report` | Let the agent [report friction](../CONTRIBUTING.md#reports-from-agents) in Shikigami itself |

> [!IMPORTANT]
> Messages go out under your identity. Manual send commands still send real messages when the task service is in shadow mode. Automated external sends and production operations require separate approval. After an emergency stop, check any IDs listed in `unverified`.

### The anonymous count

Once a day at most, each computer reports the versions of Shikigami and its app, system and chip, language, which kinds of chat app are connected, whether on-call is on, the week it was installed in, and whether this is the first time this week and this month. Also how far the setup got, whether anything was sent and whether anything was drafted in the last day, which kinds of fault there were, and whether it uses Claude or Codex. It sends no id, account or name, nothing from your chats and not what an error said, and the server keeps only sums. It is sent only if you say yes, for the first time 24 hours later. The Mac app asks once in a window when its first setup is done; without the app, the installer asks once in your terminal. Closing the window, just pressing Return or not answering within 30 seconds sends nothing. After a no you are not asked again, and everything works the same. What a later version adds is asked of those who agreed before. Until they choose the report stays as it was, and a no ends all of it.

```sh
shikigami stats show   # the next report, letter for letter
shikigami stats off    # nothing is sent any more
```

To block it for good, set `DO_NOT_TRACK=1` or `SHIKIGAMI_NO_STATS=1`, or make an empty file `~/.config/shikigami/no-stats`. For a whole computer, make `/etc/shikigami/no-stats`, or `%ProgramData%\Shikigami\no-stats` on Windows. The [privacy policy](https://shikigami.leeguoo.com/en/privacy/) has the details, and the [server](../stats/README.md) is in this repository.

The messaging and group collaboration modules originated in [Open Cross Session](https://github.com/leeguooooo/open-cross-session).
