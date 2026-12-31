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

What nothing was heard of for a week stands below the rest, under "Nothing heard for a while". It is not taken for done. What waits for you stays among the open ones for a month. A date ahead keeps a matter there too, and when you say in the daily report that it is not over, the week starts anew.

## Notes

Notes are what you ask your AI to remember. [memory-use](https://github.com/leeguooooo/memory-use) keeps them, and every Claude Code and Codex session can look them up. Press Start on the Memory page and agree once. No account is needed.

- **On this computer**: they are in `~/.local/share/memory-use/notes` by default. The page says how many there are and opens the folder.
- **In a repository of yours**: for a copy, or for several computers, press "Sync to my repository". Shikigami installs `gh`, GitHub's own program. You sign in and create the repository on GitHub's page yourself. Only private repositories are taken, notes that are there already stay, and from then on it syncs every 15 minutes. For GitLab, Gitea and others, paste the address.
- **Not synced**: the page says why, for example that the sign-in ran out, that there is no connection, or that the repository is public now. The notes are still on this computer.
- **You use memory-use already**: it is found, and there is nothing to set up. If it is too old, the page offers the update.

A new Mac has no git and python3. Apple then shows a window of its own to install them, and Shikigami says so before you agree. If the notes stay only on this computer, you are told once, after five days.

## Where it comes from

| What | From |
| --- | --- |
| Matters, and what came of them | The [daily report](oncall.md). Without daily reports there are no matters, and the page says so. |
| People | The People page. Work and private life stay apart, as they do there. |
| Dates | The Dates page. One belongs to a matter when it is about the same thing, whichever chat it was agreed in. From another chat, more of the words have to fit. |
| Sessions | The Claude Code and Codex sessions that worked on it |
| Notes | Your memory-use notes, which you can [start](#notes) on the same page. A note belongs to a matter when a session of it named the file and the note is about the same thing. |

Every link says why it is there. When Shikigami is not sure, it makes no link.

## One matter under several names

A matter that goes on for days is often called something else each day. The daily report joins its days when it is made, and looks back a month for that. What it missed is joined later: without an AI where the words and the place are the same, else in the question for the next report, so it takes no extra one. When the AI cannot tell, the page asks you, at most once a day, and it can wait. After two weeks it stops asking.

## Put it right

- **Rename** a matter, and it keeps your name for it.
- **Cut** a link, and it does not come back.
- **Split off** a day that is about something else. It becomes a matter of its own and is not joined again.
- **Forget** a matter, and it is gone with its links and its search entries. It is not built again. The daily report, the session and the note it came from stay where they are.

```sh
shikigami recall forget <id>
```

## What stays private

Everything is in `~/.shikigami/oncall/memory.sqlite` on this computer, readable by you alone. None of it is in the anonymous counts. Text that looks like a password, a key or a code is left out, so it cannot be found here either.

Searching uses no AI. Only the button for a short answer gives the entries that were found to the AI you chose for sorting.
