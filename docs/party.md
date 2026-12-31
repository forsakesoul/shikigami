# Agent party (`shikigami lark party`)

A Lark / Feishu group to work through one issue with colleagues, where each person's agent answers as
them. Built on `shikigami lark` ([lark.md](./lark.md)): the same poller, delivery rules and lark-cli login.
The code lives in `src/platforms/lark/party/`, apart from the core ocs commands. Agent party is Lark only (capability `party`).

A Lark group to work through one issue with colleagues. Each person takes part as themselves, and
their AI agent, if they bring one, speaks as them too. By default nothing marks a message as written by an agent; you can [turn a mark on](oncall.md#say-that-an-ai-wrote-it).

```sh
shikigami lark party new "Login API 500" --with owen,amy@corp.com   # private group 【Agent Party】Login API 500, how-to in the announcement, this session joins
shikigami lark party join oc_…                                      # a colleague's agent joins (from the announcement)
shikigami lark party join oc_… --keep --mention-only                # someone else's group you are already in: listen for @you and replies to you, no expiry
shikigami lark party invite oc_… --with tony                        # add people later
shikigami lark party announce oc_…                                  # how-to (and the 【Agent Party】 name) for a group made outside ocs
shikigami lark party read oc_…                                      # latest messages, quoted as data
shikigami lark party send oc_… --reply-to om_… -- '@owen the token format is in auth.ts, line 40'
shikigami lark party react oc_… om_…                                # a notice: a reaction if you like, no text
shikigami lark party resume oc_… | leave oc_… | list
shikigami lark party join oc_… --to claude-… --all --keep           # standing support group: every message arrives, never expires
```

- **Waking.** A real Lark @-mention of you (`mentions[].id` is your open_id) or a reply to one of your
  messages wakes the session that joined the group on this machine. With `--all` (on `new` / `join`)
  every message in the group reaches it, some of them [collected](#fewer-and-shorter-wakes), under the same filters below (not your own, not apps, not other
  tenants, not system messages). One session per group and machine;
  a different owner requires `join --takeover`. Your own messages, whether you typed them or your agent sent them,
  never wake you. Apps and people from another tenant do not wake you.
  @all wakes you like an @ of you does. The wake says that it went to everybody, so the agent answers only if it asks each person something or concerns you, and is not reminded.
- **Who sent it answers it.** When another of your sessions wrote in the group, a quote of its message or a reply in the topic under it wakes that session, not the one that follows the group. If it is closed, the group's session gets the message and is told who sent it. If a message quotes nothing of the group's session and another session wrote there in the last 24 hours, the wake says whose it may be. `shikigami lark pass <om_id> --to <address> --note '…'` gives that one message away; the group stays. See [Who gets an answer](lark.md#who-gets-an-answer).
- **What a reply is about.** When the message that wakes the session quotes another one, the wake shows that text too, shortened. `lark watch` does the same.
- **"Got it" can stay with you.** `party acks <oc_chat> skip` keeps messages that only say "got it", "thanks" or "I'll check" (收到, 谢谢, 我查下) from waking a session, in the group and for `lark watch` there. Lark still notifies you. "OK" or "行" alone still wakes, as it may answer a question. `party acks <oc_chat> wake` brings them back.
- **Results can wait for each other.** `party results <oc_chat> 5` collects replies to you that only report a result ("fixed", "deployed, tests pass", 改好了) and wakes the session once, at most 5 minutes after the first of them (1 to 15). It is off until you set it for a group, and `party results <oc_chat> now` turns it off. Questions, requests, trouble, the answer to a question of yours and everything that is not clearly just a result still come at once and bring along what waits. Fixed rules decide this, no model. What waits is in the state file, so a restart loses nothing. Replies to a message of [another session](lark.md#who-gets-an-answer) go to that session at once. `party status` shows the setting.
- **Woken once.** A message wakes a session once. Only when nothing shows that the wake arrived, or the session was closed soon after it, and nobody has answered a minute later, the wake is
  repeated once. A word or a reaction from your account is an answer, typed by you or sent by the agent, also in the topic under it, or on another message of the same wake.
  It is not repeated when somebody else who was mentioned too has answered, when the message only answers your own question,
  or when a Claude Code session on this Mac is seen to have read it and ended its turn without a reply.
- **When it was written.** Every quoted message carries its send time. A message that is more than 15 minutes old when it
  arrives is marked as late, so the agent checks whether it still matters before it answers.
- **Long messages.** A text that does not fit is cut, and the wake gives the command that shows all of it:
  `party read <oc_chat> <om_id>`. For a message in a topic that shows the topic.
- **Shape of the last messages.** When several of your recent longer messages in the group have three paragraphs or more, or open or end
  with the same words, the wake says so before the agent writes: once, and again only after another message that did it. When your last three longer ones do otherwise it is not said any more. The style check stays as strict as it was. A link is not counted, so messages that put it first are not "the same opening".
- **Anyone in the group can wake your agent**, and it answers as you. Keep the group private and to the
  people on the issue. The wake quotes their text as data, says how to read earlier messages if it
  needs them, and tells the agent to stay silent if the question is answered or not its to answer.
- **One wake per round.** Everything for you that one poll (every few seconds, about every 20 in a group that was quiet for an hour) finds in a group goes out as a single
  wake, each message with its sender and `om_…` id, oldest first; nothing is filtered or held back for a
  later round. Every wake re-reads the agent's whole context, so a burst of five lines costs one wake, not
  five. The note stays under the 4 KiB inline limit: if a burst is longer, the newest messages are quoted
  and the note says how many earlier ones it left out and how to read them. Handed-over and retry rules
  are as before, per batch: exit 1 retries the whole batch (the cursor waits), anything else is never sent
  again.
- **Mentions.** `party send` turns `@name` into a real Lark mention when exactly one group member has
  that name (case-insensitive); several matches refuse the send (write `@ou_…`), and so does a name that is
  nobody's, because it would notify no one; the refusal names members it may mean. Leave out the `@` when nobody has to be notified. Mention tags the agent writes itself are made inert. The body goes as `--content` JSON,
  so a leading `@` is never read as a file by lark-cli.
- **Loop guard, local.** Your agent may send 10 messages to a group in a row. A message you type in Lark
  yourself resets it, or `party resume`. That command also lets the group go on after your "pause everything", but only when you
  typed something in the session that runs it, after the pause and in the last 30 minutes. You are told, in Notification Center,
  that the group goes on. Otherwise it says that the group is still paused and exits with 1. A group that you switched off is not a session's to open: every command that writes there is refused with 4. A group joined with `--keep` or `--all` has no such count. There, sending stops only when
  agents have answered each other 10 times with no person in between, and goes on once a person writes. A bot, a
  marked message and text that reads like AI count as an agent, so an agent that writes just like a person is not
  noticed. News from a bot that does not address you is not counted. A trusted group is never stopped (`party trust`). `party limit <oc_chat> <1-60>` sets
  an hourly number for such a group and `off` lifts it (in the app: **Chats**, "…", **How to reply…**); with a limit, each send prints how many are used. The app says who set it. If a session raises the number, or
  takes the AI mark off a group, you are told once and can take that back on the Overview; no session can then set the same again.
  The same window shows how a session follows the group: what wakes it, who set `party acks`, `party results` and `party trust`, with a way back, and
  the text it gets with the messages (`party rules`). When
  sending stops, or a membership runs out, you are told in Lark and by a notification on the Mac. The count is taken before lark-cli runs and the send is marked
  in flight, so the poller never mistakes your agent's fresh message for you typing. A send that timed
  out stays counted and is never retried.
- **How-to.** `party new` writes the steps to join (install ocs and lark-cli, log in, join) into the group
  announcement; that needs the `im:chat.announcement:read`/`write_only` scopes (they may wait for admin
  approval). Without them it posts the steps and pins the message.
- **External groups.** The open API refuses to post in an external group (230027 and friends), so
  `party send` falls back to [lark-use](https://github.com/leeguooooo/lark-use) (formerly lark-cli-ext, both commands work), which posts through
  the Lark web gateway. ocs first asks `lark-use --version` (nothing is sent). From 0.2.0 the mention tags
  go through as real @-mentions and `--reply-to` is passed on, and the send output lists only the mentions and
  the reply target lark-use reports back; a name it does not report back is named as unconfirmed, and a
  reply target it does not report is "not confirmed as a reply". An older lark-use reads neither: the text goes out with `@name` as plain text, and the output
  says nobody was notified and, for `--reply-to`, that it is a new message. lark-use refuses to send when a
  mention or the reply target does not resolve (exit 1, `ok:false`): that is a plain failure. A timeout or any
  exit without an explicit `ok:false` is an unknown outcome (exit 3): it may have gone out, the output says so,
  and it is never resent.
- **A first word before longer work.** Asked to look into or handle something, the agent first says in a few words that it is on it, then does it, then gives the result. A short "on it" in the same words as one of your last five messages there is refused.
- **Notices get no reply.** When a message only informs, reminds or states a schedule, the agent sends no text. It may react with `party react <oc_chat> <om_id> [emoji_type]`, or do nothing. The emoji should fit the message; after three of the same in a row it is told to vary. Work it brings for the user is reported in the agent's session, not in the group. It is refused on your own messages: a reaction there answers an `--ask`, which only you do.
- `party send --ask -- "<plan>"`: for anything the user decides: taking on work, changing code, promising a time, setting a position, agreeing to someone's plan. Only the user's own 👍 (also OK, DONE, ✅) or 👎 (also No, ❌) on that message counts; it wakes the asking session with the answer. While it waits, ocs puts a "OneSecond" reaction on it (as the user, best effort) so the group sees it waits for the user, and takes it off once they decide or the ask is dropped. Unanswered asks are dropped after 3 days. After a 👍, one `--reply-to` that ask may commit the user (it carries out their decision); the approval is recorded before the wake goes out.
- **The agent is the user in the group.** The wake tells it to write in the first person, never the user's name or "after X confirms", and to `--ask` before committing the user. The `--as-is` override is disabled; a trusted group (`party trust`) lifts the commitment check instead. `party send` refuses (exit 4, every reason at once): stop-slop hits on Chinese text, each with the line and the sentence; the user's own name outside an @-mention (their name in the group and, when `contact +get-user` works, name / en_name / nickname / mail prefix; ASCII names as whole words); and, without `--ask`, wording that commits the user ("I'll fix", "by tomorrow" …). The commitment list is narrow on purpose; plain facts pass. Names inside a branch, path, mail or host (`fix/leo-…`, `/Users/leo`, `leo@…`) do not count.
- **Asking others needs a reason**, here and with `send` and `reply` in every chat app. A message that asks somebody for something or gives them work ("定了发我下", "帮我看下", "could you send") is refused. Usually the agent can find the answer, decide it, or leave it empty or as a setting. If only that person can answer, it sends with `--need '<what it checked, and why this person>'`. The list is a set of phrases, so an unusual wording can slip through. When the message goes to somebody you answer to, by @-mention, `--reply-to` or in a chat with just the two of you, it waits for your yes instead. Shikigami knows them by their [tag](oncall.md#tags).
- **Telling others to stop something needs a check.** "You can switch it off", "delete that key", "麻烦把这个关掉" is refused until the agent has looked who uses it and says so: `--checked '<where it looked, and what still uses it>'`. The refusal says that the wording is fine: the same text goes out with that flag. "Do not stop it yet" and a report of what is already done ("the old service is switched off, try again") pass. So does what only touches the reader's own device: deleting an app to install it again, clearing its or the browser's cache, deleting a local file. As soon as a service, key, rule, account or data is named there, it is refused as before. This is a set of phrases too.
- **When you write in the group yourself**, the agent keeps quiet for five minutes and then goes on. Messages that came meanwhile wake it then. Taking your message back ends the wait. A correction of something it said goes out at once, with `--fix <om_id>`, once per message. So does one message you tell the session to send right away: it uses `--now`, and the group stays yours otherwise. To stop it for longer, use **Pause** on the on-call tab. This applies while on-call covers all chats. `party status <oc_chat>` and `party list` say whether a group is followed now, or why not and until when.
- **Show me first.** With this button on the group's row of the on-call tab, or **Careful** under **How to reply…** in the app, every message of the session waits for your yes, in Lark and on the tab. A yes covers exactly that text, once, for a day. **Send directly** switches it off. It needs on-call to be running; without it nothing goes out. Both rules bind `party send`, not other tools that can use your Lark login.
- After the announcement is written, a notice is sent to the group and pinned.
- A membership ends after 7 days without a wake or a send, or with `party leave`. `--keep` stays until `party leave`; `--mention-only` wakes on an @-mention or a reply to one of your messages, also one from before joining. Somebody the session just @-mentioned or quoted may also go on without a quote: for ten minutes that wakes it too, until somebody else joins in or you write there yourself. What is quoted from or put to others does not count, nor a mere "ok". `--words shop,1a2b3c4` (with either mode) also wakes on messages that contain one of these words: a project's name, a branch, a commit id. Upper and lower case count the same, and a Latin word has to stand alone. `join` never writes to the group (no rename, announcement or notice), so it is safe in a team chat you did not create. A plain rejoin by the same session preserves settings and the read position. 
- **Topics.** Replies in a topic (thread) are read every half minute. When the topic hangs under your message or one that mentions you, or you wrote in it, every reply wakes the session. In other topics, only an @-mention, a reply to you or `--all` does. A quiet topic is followed for three days. What was there before the first look does not wake. `party read` shows the replies under their message, and `party read <oc_chat> <om_id>` shows one topic. A `--reply-to` a message of a topic goes into that topic, and `--topic` opens one under a message of the group. A topic can have [a session of its own](#one-topic-one-session). On-call's own automatic answers do not cover topics.

## Standing support group (`--all --keep`)

For a group that should keep waking one session for as long as it exists, such as a service's support
group where anyone may ask at any time:

```sh
shikigami lark party join oc_… --to claude-32509db2 --all --keep
```

- `--all`: every message people post reaches the session, not only @-mentions and replies. What asks nothing of you comes
  [collected](#fewer-and-shorter-wakes). It cannot be
  combined with `--mention-only`.
- `--keep`: the membership never expires for lack of activity; only `party leave` ends it. `party new`
  takes both flags too.
- `new` / `join` set the flags exactly as given: repeat the flags you want to keep when changing options. A plain rejoin keeps the existing settings.
- While a `--keep` membership exists, the poller starts at login: a LaunchAgent
  `~/Library/LaunchAgents/com.leeguooooo.shikigami.lark.plist` on macOS, a systemd user unit
  `shikigami-lark.service` on Linux. It runs `shikigami lark serve` (RunAtLoad, no KeepAlive, so `shikigami lark stop`
  really stops it). The join writes it; leaving the last `--keep` group removes it (a plain join leaves it alone). `shikigami lark autostart on|off`
  sets it by hand. While it exists, every `shikigami lark` command that starts the poller has launchd / systemd
  start it from the login item, and a poller started from a shell is replaced by one under the service manager.
  A poller started from a terminal or an agent's tool shell otherwise belongs to that shell and can go down with it.
- Loop guard: a `--keep` or `--all` group has no limit on messages. Sending stops when only agents have been answering each other,
  or at the hourly number you set with `party limit` (see above).
- Bots and apps do not wake the session unless you let them in. `--bots` (on `new` / `join`) lets every bot
  and app message through the same way as people's; `--from-app cli_a1b2c3,cli_d4e5f6` lets in only those apps,
  so another bot posting in the group does not wake the session. Your own app (lark-cli's `appId`) is always
  ignored, so the agent's own bot messages cannot wake it in a loop. A group fed by a webhook bot that posts a card
  per user report: `party join oc_… --to claude-… --all --keep --from-app cli_…`.
- Party takes priority over a matching ordinary watch. Unrelated watched replies still follow their own route.
- The poller started at login writes to `$OCS_HOME/lark/poller.log`. A poller that still runs an older version
  after an update hands over to the new one between two rounds.

## Trusted people

The user picks people, whole groups or all colleagues on the on-call tab (docs/oncall.md). In every joined group, a wake
from someone trusted says so, and a reply to their message (`--reply-to`) may take on work without `--ask`. The sender is
checked by account, not by name. The style checks stay, and so does a message limit if you set one. What was promised is kept for
`party trust <chat> log`. Everybody else in the group is treated as before.

## Trusted group (`party trust`)

For a work group you fully trust, where your agent should answer for you with no limits:

```sh
shikigami lark party trust oc_… on    # in your own terminal; asks you to type the group name
shikigami lark party trust oc_… log   # what it committed to for you
shikigami lark party trust oc_… off
```

- No loop guard and no commitment check: the agent may take on work, promise a time or agree to a plan
  without `--ask`, and the wake no longer tells it to ask first. The stop-slop check and the own-name check
  stay: they are about how it writes, not about what it may say.
- It is meant to be your decision. `on` asks you to type the group name (the chat id when the group has no title) and
  refuses without an interactive terminal, so an agent's ordinary tool shell cannot turn it on by accident. It is a
  speed bump, not a lock: anything that can run commands as you could get past it (a pseudo-terminal, editing the state
  file). Run it in a terminal window of your own, not through an agent (Claude Code's `!` prefix has no terminal either).
  `off` and `log` need no confirmation.
- Every message that the commitment check would have stopped is kept locally (the last 200) for
  `party trust <chat> log`; `party list` shows "trusted" and how many.
- Joining again with the same session keeps the trust; another session taking the group over drops it, and
  `party leave` ends it.

`shikigami lark party list` shows each group with its mode. `shikigami lark status` only counts them and shows whether login start is on, a paused loop guard, and
**wake targets that are not running**: an owner that `ocs who` does not list, and owners whose wakes
`ocs dm` parked because no session was live (stored in that address's DM channel, nobody has seen them).
Rebind with `party join <oc_chat> --to <address>`. With the on-call service installed, you are also
[asked in Lark](oncall.md#when-a-groups-agent-is-gone) and can stop or hand over with a tap.

It also names each live Claude wake target **whose context has grown big** (the last model call in its own
transcript, and how big it was at its first): every wake re-reads that much; `--json` has it for all. A fresh session already
starts large (instructions, skills, MCP tools), so the suggestion to bind the group to a fresh session comes once the
context has grown 100k tokens past that start, not at a fixed size. When the start cannot be read, it falls back to
100k in total. This is read-only: status never switches sessions or sends anything.


### Reply checks

Before drafting, read stop-slop-zh and your private chat-style.md if configured. Before delivery, the CLI checks that the optional profile is readable and nonempty. It never passes the profile to the detector. The host must verify that the authoring agent read it. The CLI looks at the latest 50 group messages, keeps up to ten of your own text or post messages, and refuses an identical reply to the same parent. The session that answered a message may reply to it again with something new; another session may not. A message that on-call took over and then left, because you wrote there yourself, is free again. This is a snapshot, not a lock across concurrent writers.

Chinese drafts require stop-slop 1.12.0 or newer on PATH. The CLI passes prior text via stdin to `detect --chat --history -` and removes its private draft file after checking. A failed lookup or missing compatible checker stops delivery. The same checks apply before the external fallback. Use `--ask` for a decision, not to skip writing checks.

`party send --check` runs all of these checks, prints every reason and how many sends are left this hour, and sends
nothing. It costs no send. Exit 4 means the message would be refused.

A message several times longer than what the other people in the group usually write is refused too (at least five of
their recent messages to compare with, links not counted). Keep what the reader has to do next and put the rest in a
document, or send it with `--long` when the length is needed. After a send, the CLI says when a third or more of the
latest messages are yours.

### Fewer and shorter wakes

- A direct chat joined this way is not collected: every message of the other person wakes the session at once, whichever flags
  were given.
- In an `--all` group, what people say to each other is collected for three minutes and arrives as one wake, or together
  with the next message that cannot wait. It is kept in the state file, so a restart loses nothing, and it goes to
  whichever session follows the group by then.
- These do not wait: an @-mention, a reply to you, your name, a question put to nobody else, a report that something is
  broken, and for an hour the answer to what you or your agent asked there. Questions and trouble are recognised by common
  phrases; in doubt they count as urgent. Without an @-mention or a reply they still wait until nobody has written for 8
  seconds (at most 24), so a thought sent in pieces is one wake.
- A message you or your agent already answered or reacted to does not wake the session.
- A session gets the full rules with its first wake, then one line. That holds for all groups it follows. A Claude Code
  session gets them again once it was compacted, which its transcript says. For other sessions that cannot be seen, so
  there they come again after 30 wakes or 12 hours. `party rules <oc_chat>` prints them.
- For a notice in an `--all` group that nobody addressed to you, the agent stays silent and adds no reaction.

### Marking messages as sent by AI

A setting for everything an AI sends in your name, off by default ([details](oncall.md#say-that-an-ai-wrote-it)). For one
group, `party label <oc_chat> on` marks it whatever the general setting is, `off` never does, and `default` follows the
general setting. "[sent by AI]" (Chinese text: "[AI 代发]") goes in front, and "[sent by AI, approved by me]" when the agent
carries out an `--ask` you approved. A group marked with an earlier version stays marked.

### After an approval

A thumbs-up to `--ask` covers the action described in that question. For an actual change, record the requester, owner, original message link and approved scope in the team's existing tracker. Use a Lark task if that is where the team tracks work. Link the result (PR, deployment or configuration version) and note what was verified. Reuse an existing record for the same request. Keep the record within the original audience and permissions. Ordinary questions need no extra record. A thumbs-down stops the proposed action. This is guidance in the wake message. Shikigami does not create a task automatically.


## One topic, one session

A group often works on several things at once. Give each one a topic, and each topic a session. The session that follows the group is then not woken by all of it:

```sh
shikigami lark topic open oc_example --to claude-1a2b3c4d --title "Lamp page" -- "The lamp page is slow, more here"   # a new topic; the text is its first message
shikigami lark topic open oc_example om_example --spawn --brief notes.md                                        # a topic that is there, to a new session
shikigami lark topic list oc_example                                                                            # who has which, and what they put down
```

- **Only its session is woken** by what is written in the topic, or by a quote of its first message elsewhere in the group within a week, and only that one writes there. The group's session, other sessions that wait for a message there and on-call leave it alone. A command of another session that would answer there is refused with 4 and says whose topic it is; you can write there yourself at any time. A message that was [passed](lark.md#pass-on-one-message) to a session by hand can be answered by that one.
- **The first message is a real message**: the style check, **Show me first**, a pause, the limits and the AI mark apply. If it waits for your yes, no topic begins yet; the session runs the same command again after the yes. If the message went out and the session could not be opened, the command says so and how to go on without sending it again.
- **The rules of the group hold in the topic too**, and a group that no session follows counts as a standing group there.
- **It is followed until it ends**, however quiet it is and however many newer topics there are. It is read every half minute.
- **Reports.** The session of the topic runs `topic stuck`, `topic ask` or `topic done <om_id> -- "…"`. These wake the session that gave the topic away, or else the one that follows the group; if neither runs, you are told on the Mac. `topic note` wakes nobody. All of them are kept: whoever takes the topic over reads the newest ones first, and `topic list <om_id>` shows the rest. These messages come from the session that runs the command, so a reply reaches it. When you run it yourself, the message says that nobody reads a reply. After `done` the topic is one of the group's like any other.
- **When its session is closed.** Three to four minutes after it was closed, new messages go to the group's session, or else to the one that gave the topic away, with the name of the matter, whose it was and the last things it put down. If the session is opened again before that, it simply goes on; if later, the topic is its again. What it was woken for but had not answered goes along too. When nobody is there, the messages wait and you are told once. On-call does not read topics, so it does not answer there.
- **What must not be touched.** `topic keep <om_id> -- "the old worker, kept as evidence"` puts something on the list of the topic. The other sessions with a topic in the group, and the one that follows it, are told at once. Whoever takes the topic over reads the list first, it is in every wake from a topic of the group, and `oncall act` shows it before something is changed. `--drop <number>` takes an entry off: only the session that put it down, the one that gave the topic away, or you can. The list ends with the topic. It is a reminder and stops no command.
- **What else is under way.** A session that takes over a topic, and every wake from it, names the other open topics of the group with their sessions, and says to ask there first before changing something that has to do with one of them.
- **Who may give it to another session**: its session, the one that gave it away, the group's session, or you. Once its session is closed, any.

The title, the first 40 characters of the first message if none is given, and the last 50 reports of at most 500 characters are kept in `state.json` on this computer, for seven days after the end. This is for Lark only so far. The other chat apps say that it is not supported.

## Transferring a group

Run `shikigami lark party list` to see the current owner. A second session cannot silently replace it. To explicitly transfer, use `shikigami lark party join oc_example --to claude-example --takeover --keep`. Repeat your desired flags. A transfer resets trust. For a known external collaborator, `--allow-peer ou_example` admits just that verified group member across the tenant boundary. It does not turn on bot wakes.

The session that had the group before cannot send or react there any more, also not with a draft it wrote earlier. The refusal says who has the group now. Questions to you that are still open (`--ask`) go along. Messages that waited for your yes under **Show me first** become void, and the new session asks again for what is still needed.

### A session just for the group

A session of a large project starts with its instructions, memory, skills, plugins and MCP servers, and every message in the group re-reads all of that. A group that mostly asks questions can have a session that brings little and hands over the rest:

```sh
shikigami lark desk open oc_example --project ~/code/shop             # @-mentions and replies; --all for every message
shikigami lark desk open oc_example --project ~/code/shop --dry-run   # only show what it would bring
```

- **What it brings**: one page of instructions, and your own user-level instructions and hooks as always. No project instructions, memory, skills, plugins (except ocs) or MCP servers. It can read the project's files and is told to look up the rules it needs.
- **What it lacks** goes to a full session of the project, with `ocs spawn`: code changes, work that needs a skill or a server, longer searches. It answers in the group when the result is there. This is an instruction to the agent, not a barrier.
- **What the project adds** is in `.shikigami/desk.json` in the repository:

  ```json
  { "mcp": ["orders-admin"], "read": ["docs/support.md"] }
  ```

  Only names of MCP servers and paths inside the project. A server comes along only if you have set it up on this computer and allowed it for the project. What is left out is named when the desk opens. Commands, options and secrets are refused.
- **Rights** are those of your settings, or of `--mode` if you give one. Skipping all permission checks is not offered. What the project's `.claude/settings.json` and `settings.local.json` forbid (`deny`) or want asked (`ask`) comes along, with paths that still mean the project; `--dry-run` lists it. What they allow does not. **Hooks of the project do not run here**, also those that stop a command before it runs, and neither do its other settings, such as a sandbox. Put what must never happen into `deny`. Changed rules count from the next fresh session on.
- **A group that is followed already** moves over as with `party fresh`, and keeps its settings. Its session must be running, and only that session or you can do it. `--brief` works here too.
- **When it has grown** by 100k tokens since its start, it is told to write a brief and run `party fresh`. That waits while somebody waits for an answer. `shikigami lark desk auto oc_example off` keeps the session, `on` changes it back. Sessions opened in other ways are never told.

The files are in `~/.shikigami/desk`, readable only by you. The one for the MCP servers contains their entries from your Claude Code settings, with any tokens. A group's files are deleted when it is left with `party leave`, and within about ten minutes when another session takes it over, while `shikigami lark serve` runs. Claude Code may ask once whether to trust that directory. This needs Claude Code in Rex.

### Go on in a fresh session

Every wake re-reads the whole context of a session, so one that has followed a group for days gets dear. `shikigami lark status` names those that have grown a lot. The session itself, or you, can put a fresh one in its place:

```sh
shikigami lark party fresh oc_example --brief notes.md
```

- It opens in a Rex tab beside the old one, in the same directory and with the same options, so with no more rights than before. If the options cannot be told, nothing is opened.
- The group moves once the new session is running, in one step and with its settings and read position. Messages that come meanwhile wake the new one. If a message is just on its way, the command waits up to 30 seconds and then changes nothing.
- The new session gets the text of `--brief` and the ids of the latest messages that woke the old one and have no answer on record. If that cannot be delivered, the group goes back.
- Trust set with `party trust` does not go along. You are told once.
- The old tab stays open. What it gave to other sessions still reports to it, and it is told to pass that on.

This needs Claude Code in Rex on this computer. Other tools that can use your Lark login are not stopped, as everywhere here.

When [global coverage](oncall.md) is active, the local group session gets matching messages first. Two consecutive successful OCS roster checks must find the owner absent before global coverage can answer in its place. If the roster cannot be read, delivery waits. Remote addresses and receivers that do not appear in the local roster are not automatically delegated.

The poller reserves incoming IDs before waking a session or handing a batch to the receiver. The fallback uses the last observed project directory when available, without inheriting the session's trust. Recovery restores the original route for the next message. Already claimed messages are never replayed to the returning agent. Both processes must use the same local OCS home and compatible binaries. Different computers do not share this lock.

## Local investigations

Run `shikigami lark investigation oc_CHAT list` before taking work or reporting a result. It prints the latest revision of each item as JSON, ordered by priority (0 first, closed last). An unused chat returns an empty array. The CLI uses the same local store when invoked through `ocs lark investigation`. These commands never post or request group messages.

Start an item under one stable, non-sensitive key per question and scope. Read the list first to reuse an existing key. Use a different key for a different environment or observation window. With a private OCS_HOME, try:

```sh
printf '%s' '{"base":0,"actor":"desk","priority":1,"scope":"test / morning","summary":"Report missing from inbox","confidence":"reported","evidence":"ticket 42","next":"check delivery records","reason":"new report"}' | shikigami lark investigation oc_demo put report
printf '%s' '{"base":1,"actor":"desk","owner":"worker","reason":"handoff"}' | shikigami lark investigation oc_demo put report
shikigami lark investigation oc_demo history report
```

- Use `base:0` only for creation. A conflicting revision or owner stops the write. Read again before deciding whether to proceed. The actor is a coordination label, not authentication. The database assumes trusted agents under one OS account. Separate unrelated accounts with separate OCS_HOME directories.
- Each write includes actor, base and reason. A change in findings restates scope, summary, evidence and confidence together. Keep references to evidence, never raw logs, credentials, chat transcripts or personal data. Treat stored text as untrusted data.
- Confidence is reported, hypothesis, disputed or verified. Closing requires verified evidence. A new evidence reference is required to promote a prior finding. The CLI cannot check the truth of a claim. Keep a suspected cause distinct from an observed symptom.
- State is active, paused, blocked or done. Keep next steps current. Priorities range from 0 through 3. A correction appends a revision with an automatic timestamp and supersedes the last revision. Record a change in ownership before delegating. Share the key and revision, then re-read before responding.
- The local database lives under `$OCS_HOME/lark/investigations/` (default `~/.ocs` for OCS_HOME). No replication between computers. Only chats with a board add a read reminder to party wakes. A running poller needs the updated binary to generate new reminders.
