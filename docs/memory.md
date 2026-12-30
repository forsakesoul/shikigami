# What Shikigami remembers

English · [简体中文](memory.zh-CN.md)

The Memory page of the [app](../app/README.md) shows your matters: what was settled, with whom, in which chat, in which session, and which of your notes belong to it. Ask in your own words, or open a person on the People page: their card has the matters with them.

```sh
shikigami recall                     # the matters, open ones first
shikigami recall refund timeout      # those that fit, with people, sessions and notes
shikigami recall show <id>           # one matter: how it went, and what belongs to it
```

You can also ask any agent session: "how did we settle the refund timeout?"

It works with any chat app, with several, and with none: what your agent sessions did is enough.

## Where it comes from

| What | From |
| --- | --- |
| Matters, and what came of them | The [daily report](oncall.md). Without daily reports there are no matters, and the page says so. |
| People | The People page. Work and private life stay apart, as they do there. |
| Chats | Where it was talked about. A group is also found by its name. |
| Dates and to-dos | The Dates and To-dos pages. One belongs to a matter when it was agreed in the same chat and is about the same thing. |
| Sessions | The Claude Code and Codex sessions that worked on it |
| Notes | Your memory-use notes, if you have them. A note belongs to a matter when a session of it named the file and the note is about the same thing. |

Every link says why it is there. When Shikigami is not sure, it makes no link and lists it under "May be related": another matter with the same number or link, in the same chat, session or with the same person, or a date or to-do with a similar name. Work and private life are never suggested for each other.

The daily report is made as long as there is an AI to use and nothing is paused. Where it is not, the page says why and has the button to change it.

## Put it right

- **May be related**: say that it is, or that it is not. Two matters that are the same become one, and you can take them apart later, each as it was. What you turned down is not suggested again.
- **Rename** a matter, and it keeps your name for it.
- **Cut** a link, and it does not come back.
- **Forget** a matter, and it is gone with its links and its search entries. It is not built again, nor is what you merged into it. The daily report, the session and the note it came from stay where they are.

```sh
shikigami recall rename <id> <new name>
shikigami recall unlink <id> <person|session|chat|note|date|todo> <ref>
shikigami recall yes <id> <matter|date|todo> <ref>   # or no; two matters become one
shikigami recall split <id> <other id>               # and are taken apart again
shikigami recall forget <id>
```

## What stays private

Everything is in `~/.shikigami/oncall/memory.sqlite` on this computer, readable by you alone. None of it is in the anonymous counts. Text that looks like a password, a key or a code is left out, so it cannot be found here either.

Searching uses no AI. Only the button for a short answer gives the entries that were found to the AI you chose for sorting.
