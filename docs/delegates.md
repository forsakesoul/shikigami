# Let somebody else decide

English · [简体中文](delegates.zh-CN.md)

Sessions put what they may not decide themselves [to you](oncall.md#decisions-that-sessions-need-from-you). If a colleague knows a group or a project better, let the sessions ask that person instead.

## Set it up

Tell a session: "for this group, ask Tess" or "ask Tess and Mia about project Starmap". It looks the people up in Lark and suggests them. The suggestion waits for you on the on-call tab under **People who decide for you**, and in the Mac app under **Settings > AI and replies > People who decide for you**. Read who it is and what they would decide, then agree. A suggestion lapses after three days.

| Setting | Counts for |
| --- | --- |
| A group | Requests about that group, not from direct chats with its people |
| A project | Requests of sessions that work in its repository, or that name the project. Projects are those of your [tags](oncall.md#tags). |
| Everywhere | All other requests of all sessions, whatever group or direct chat they come from |

**A group means that group only.** In a direct chat with the same person, or in another group, their word does not count, and requests from there still come to you. A wake from that direct chat tells the session so. The first time a session asks you something from it (`oncall ask --chat <the direct chat>`), the request brings one more choice: react with 🤝 (SHAKE), or press the button on the on-call tab, to agree and to let that person decide in your direct chat too. It covers that one chat, on the terms of the group: high-risk matters only if they are switched on there. A plain 👍 agrees to the request and changes nothing else. For three days the suggestion also waits where you set people. It comes again only after you changed the group's setting. Ending the setting of the group does not end the one for the direct chat: each has its own button.

The narrowest one counts: group, then project, then everywhere. Without any, you are asked as before. Up to five people can be in one setting.

**High-risk matters still come to you**: what cannot be undone, production releases, deleting data, spending, and access or secrets. Each setting has a switch, **Also what is high-risk**, that gives these to the people too. It is off at first, asks you to confirm, and goes off again when the people change.

Only you can set, change or end this, by a click on the on-call tab or in the Mac app. There is no command for it, and a paired phone cannot do it. The people you name cannot change it or pass it on.

## Without Lark

**Beta: nobody has tried this with a real account yet.** It is off until you agree to a suggestion. Please tell us how it went, without names or chats.

In WeChat, DingTalk, Slack, Telegram and WhatsApp the same three settings exist, kept apart for each app and account. Tell a session "ask Tess about project Starmap". It suggests that with the exact name of the person in that app. You agree in the app under **Settings > AI and replies > People who decide for you**, or, without the Mac app, with `shikigami oncall answer` in your own terminal.

These apps are different from Lark in what they tell, so:

- **Always in a direct chat**, also for a group: one person at a time, one question at a time. Reactions are not read. What the person writes next is the answer.
- **You write there yourself, or anything else goes out there in your name:** nothing after that is taken for an answer, and the question comes to you.
- **After four hours without an answer** the next person is asked, and after the last one, you.
- **High-risk matters always come to you.** There is no switch for them here.
- **While the app is on trial or paused**, nobody is asked. End the trial of that app first.
- **To end it**, use the app, or `shikigami <app> oncall delegate end <key>`; `delegate` lists the keys. A session can end it for you, but never set it.
- During your [leave](oncall.md#when-you-are-on-leave-yourself) these settings go on. A leave cannot name people of these apps yet.

If people are set both in Lark and in another app, the narrower setting counts; between two of the same kind, Lark.

## What they see

They are asked from your Lark account, in the words of the session:

- **The request is about a group and one of them is in it:** one message in that group, with an @-mention of each of them who is there. Everybody in the group can read it.
- **Otherwise:** a direct chat with the first person. After four hours without an answer the next person is asked.

Every question is complete: why it comes up now, two to four options, the one advised, and what happens without an answer. A session cannot send it with a part missing. "A" is enough of an answer, and so is a sentence. 👍 means as advised, 👎 means not for now.

In a direct chat the first question goes out at once. Those of the next half hour go together in one message, with numbers. They can reply "1A 2B" or answer only one. If it is not clear which one they mean, they are asked once. A choice is confirmed with "Noted".

If they use Shikigami too, and on-call covers their direct chat with you, the list **Waiting** on their Chats page and their on-call tab get a part "Decide for you": they pick an option, write a sentence, or skip it. The answer still comes from their own Lark. Their on-call never answers such a question, whether it carries an AI mark or not.

They answer by replying to that message or with a reaction such as 👍 or 👎. In the direct chat, a plain message counts too if only one message waits for an answer there. Only the accounts you named count, not others in the group and not bots. "Let me check and get back to you" is not an answer: the request goes on waiting. Nor is a message marked as written by an AI, unless the mark says that the person approved it.

Nothing goes out between 23:00 and 8:00, unless the person wrote in that chat themselves within the last ten minutes: then they are up, and the first question goes out at once. Reminders wait for the morning. After four hours there is one reminder in the group. After 24 hours without an answer the request comes to you. No answer is never a yes.

Before it goes out, the text is checked. Internal ids, paths, session addresses, secrets, words that sound like a bot, and passages from your direct chats stop it. The session then has to write it anew.

## When they say so by themselves

They need not be asked. "You can ship 2.4 now" from Tess, in the group or in her direct chat with you, is a yes too, where she decides for you. The session that reads it judges what it is about. Shikigami looks up the rest, and the session cannot change that:

- **It is their own message**, taken from Lark and recognised by account: not forwarded, not written by an AI, not edited, and not an answer to somebody else.
- **They decide there now, and did when they wrote it.** High-risk matters need the switch, as always. Without it you are asked.
- **It is less than 12 hours old and was not used before.** One message covers one thing, once.
- **It says yes and names the work**: a release, a merge, a restart. Every high-risk part has to be in it. "You can ship it" does not cover deleting a table, and a yes for the test environment does not cover production.
- **It is plain.** A question, a no, a "wait", a guess, a rule for later, a joke, a quote or something that somebody else said is no yes.
- **Nothing else of that kind waits for an answer there.**

With a condition, such as "ship it once the tests are green", the session has to check that first and say what it checked. That is kept for you, and it goes into the reply.

If anything is missing, the session asks them one short question in a reply to their message, and only the answer counts. So it is with what cannot be undone, even with the switch on. You are not bothered with it.

Right before it begins the session looks once more: if they took the message back, changed it, or wrote "wait" there since, it stops and the matter comes to you. It says in the chat when it begins and when it is done. The Overview shows for a day and a half, under **Decided for you**, what came of it, who said so and when, their words, when it was done, what was checked and how to undo it. The phone shows the same; its lock screen has only a number. **Change to no** tells the session to stop and take it back.

In the other chat apps this works in the direct chat with that person. High-risk matters go to you there. **Not tried with real accounts yet.**

## Who counts

- **The first answer counts.** Nobody gets a second message about it.
- **If somebody else then objects** before the session has begun, it stops and the request comes to you. If it has begun, the session is told to stop, and you are told as well.
- **Your own answer always counts**, also when somebody else answered in the last 24 hours. Reply in the group, or use the on-call tab or the app.

The on-call tab and the Mac app show whom a request waits for. End a setting there at any time. Requests that wait under it then come to you.

## For sessions

```sh
shikigami oncall delegate                                        # what is set
shikigami oncall delegate suggest --chat oc_example ou_example   # or --project <name>, or --all; the user confirms
shikigami oncall ask --chat oc_example '<text>'                  # about a group; --reply-to <om_…> answers a message there
shikigami oncall ask --project starmap '<text>'                  # default: the repository the session works in
shikigami oncall ask --background '<why>' --option '<…>' --option '<…>' --recommend A --otherwise '<without an answer>' '<question>'   # to somebody else: all of it is needed
shikigami oncall ask --user --checked '<…>' --advise '<…>' '<text>'   # the user, whatever is set; what reaches them needs both
shikigami oncall ask --said <om_…> --undo '<…>' [--met '<…>'] --back '<question>' '<what you do>'   # they said so unasked; --met: their condition, and how you checked it
shikigami oncall asked <id>                                      # who answered, and under which setting
shikigami oncall start <id>                                      # right before beginning
shikigami oncall done <id> '<what came of it>'                   # once it is done and checked; the user reads it on the Overview
```

## What this does not stop

- A session says itself what a request is about, and high-risk matters are recognised by `--final` and by words. A request that hides what it does can reach the wrong person.
- Whether work has begun is known only from `oncall start`.
- In a group, an answer that is neither a reply to the message nor a reaction to it is not recognised as one.
- What a message is about is judged by the session. The words are checked by rules, so an unusual joke can pass, and a plain yes can be asked about once more.
- A program that can use your Lark login on this Mac, or write to Shikigami's files, can get around this. It is no protection against a hostile agent.
