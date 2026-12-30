# People you only hear about

Colleagues pass things on: "Tomas said the API is ready next week", "I asked Tomas for the logs". You never talk to Tomas, but you want to know who that is, what was promised, and whom to ask. Shikigami notes such people, always with who said it and when.

## Where they are

In the Mac app, on the page People:

- **Graph**: a dashed circle beside whoever speaks of them.
- **List**: the last group, "People you hear about".
- **Card**: whom to ask, company or team, what they look after, and every word with "According to …" and the day. Matters in which the name comes up are listed as well.
- On the card of whoever passes things on: the people heard about from them.

In a terminal, or asked by a session: `shikigami lark oncall know heard [<name>]`. The same works with `wechat`, `dingtalk`, `slack` and the other apps, and with `shikigami oncall know heard`. `know heard --help` lists how to change them.

## When somebody is noted

- Two messages at least ten minutes apart in which the same person speaks of them. One remark is kept for 30 days and shown nowhere.
- The name has to stand in the message, and so do the numbers and days. "The client" or "their boss" is nobody.
- Never noted: passwords and codes, why somebody is away, and what an AI wrote.
- The same name counts as one person only when the same person speaks of them, the company fits, or the message makes it clear. Otherwise there are two entries, and you can join them.
- If you know somebody by that name, the words go to their card. If two people fit, nothing is noted.
- After 90 quiet days somebody is gone, unless you changed something about them. 300 are kept at most.

## Which apps are read

| Where | When |
|---|---|
| Lark | together with the learning from Lark chats |
| DingTalk, Slack, Telegram, WhatsApp, mail | together with Dates, if that is on for the app |
| WeChat | together with Dates, and only what people pass on whom you picked for learning |

There is a switch for each under People → Learning, or `know heard in <app> off`. Nothing is asked of an AI only for this: it goes along with a question that is asked anyway. Everything stays on this computer.

## Who gets to see it

- **Your own sessions** may use all of it, and are told whom it is from.
- **Drafts and answers to others** repeat it only in the chat where it was heard, or to whoever said it. Elsewhere a draft knows no more than whom to ask. Work and private life stay apart.
- When a promise passed on to you falls due and nothing was heard since, there is one to-do: ask whoever passed it on. Nobody is asked for you.

## Changing it

Change the name, the company, what they look after or whom to ask; say that two are one, or take them apart again; say that it is somebody you know. "Do not keep this person" removes them, and they are not noted again from the same people. In the app each change can be undone.
