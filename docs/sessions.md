# Go back to a session

English · [简体中文](sessions.zh-CN.md)

Close the Claude Code and Codex sessions you are done with. You can find any of them again and carry on with the same conversation.

```sh
shikigami sessions              # the sessions of the last week, by project
shikigami sessions login 500    # those with all of these words, also in what was said
shikigami open 5d9ec432         # go back to one
```

You can also ask any agent session: "open the one from yesterday where we changed the login". The [Mac app](../app/README.md) has the same list with buttons, on the **Chats** page behind the magnifier at the top left, or with ⌘3. A running session is also shown this way when you open it from its request or from its chat.

Sessions that stand at a permission prompt or a question of the agent come first, under "waits for you". One whose turn is over while a command of it still runs says so. Claude Code reports both; Codex does not.

## What `open` does

| The session | What happens |
| --- | --- |
| Is open in Rex | Rex switches to its tab. |
| Is open in a terminal of Orca, on a Mac | Orca shows that very terminal, also when several sessions share a directory. If Orca does not answer or does not confirm it, Orca comes to the front and you are told that the session is there. |
| Is open in [herdr](https://github.com/ogulcancelik/herdr) 0.9.1 or newer, on a Mac | herdr switches to its pane, and the window that shows herdr comes to the front. If that does not work, or no window shows herdr, you are told that the session is in herdr |
| Is open in Terminal, iTerm or Ghostty (1.4 or later), on a Mac | Its tab comes to the front. macOS asks once whether that is allowed; after a no, or without an answer, it goes as in the next line. |
| Is open in tmux or another terminal | You are told where, and the program comes to the front. It is never opened a second time. |
| Is closed | It opens again as the same conversation, in the directory it was started in. The new tab goes into the Rex window that has a tab in the same directory, else in the same project, else into a new one with the project's name. |
| Is closed, and there is no Rex | On a Mac it opens in the terminal it was last seen in, if that is Terminal, iTerm or Ghostty. Else in a window of a tmux you are attached to, else in the one of the three that a session was last seen in, else in Terminal. On Windows in a new tab of Windows Terminal, else in a PowerShell window. |
| Is that of a covered chat, and you give the chat's name: `shikigami open Owen` | It goes to the chat's session, or opens one if there is none. Only in your own terminal; a session cannot do this. |
| Was started in a directory that is gone, such as a deleted worktree | Nothing opens, and you are told which directory it was. |

A **new** session for a task, such as **Try it** on the page of tools, a mail for the AI, or a chat that is handed to a session of its own, opens in Rex. Without Rex, on a Mac, it opens by the same rule as a closed session that was never seen in a terminal: beside your last one, in Terminal, iTerm or Ghostty. There is no setting for it. Codex is opened by ocs, which knows Terminal and iTerm.

A session starts with the options it had before, if Shikigami saw it running. If it did not, the session gets the usual options and you are told so. If one of its options is not known to this version, nothing opens until you add `--plain` for the usual options.

With `--behind` it opens in the background and your screen stays as it is; agents use this.

If it cannot be told whether a session is open already, it is not opened.

## What the list shows

By default: sessions that are open, that you pinned in the app, that follow a chat, or that you typed in more than once. A single question with a short answer and what scripts ran are left out. A search looks through all of them, and `--all` lists them. This is decided by what the transcript says about who wrote each message, not by the title.

A session is called what its Rex tab was called when it was last seen, else by its title, else, or when that is only a link, by the first thing you typed.

One that Claude Code's own permission check stopped is marked as waiting for you, with what it wants to do. It waits for your words in its tab.

## Put away

A session that only waits for a message keeps its memory. Shikigami can close such a session and open it again when a message comes. This is off at first. Switch it on in the app under Settings > About and help, ask any agent session, or run:

```sh
shikigami put-away on               # after an hour without work; --after 90m for another time
shikigami put-away off              # those already put away go on listening
shikigami put-away status
shikigami put-away now 5d9ec432     # this one, now
```

Its tab stays, with one line that says it is listening, and the lists show it as listening. A message from a chat or from another session opens it in the same tab, as the same conversation with the same options, and is handed over with the name of its sender. So does Return in the tab, or `shikigami open`. If it does not open you are told, and the message is kept.

A session has one such tab. When it is opened somewhere else or put away again, the older tab goes. When its directory is gone, no chat or mailbox wakes it any more and no message waits for it, the tab goes too. The session stays in the list.

Only Claude Code sessions in Rex on this Mac are put away, and only when all of this can be told for sure:

- It is idle: no work, no question to you, no command or subagent running, and it never set a timer.
- Its input box is empty, and its tab is not the one in front.
- No other session waits for it, and it waits for none.
- You did not pin it, and messages did not open it three times in the last six hours.
- It can be started again as it was: its options are known, and a new shell has the same Claude settings.

When many messages come at once, two sessions open at a time, those where a person waits first. While the Mac is short of memory it is one at a time. A message marked as information waits up to five minutes.

After an hour the model's prompt cache is gone in any case, so the first answer reads the whole conversation again whether the session was put away or not.

What is put away is in `~/.ocs/lark/put-away.json`; `put-away.log` beside it has one line for each time a session was put away or opened, without titles or messages.

## What is read and kept

- The transcripts of Claude Code (`~/.claude/projects`) and Codex (`~/.codex/sessions`) are read and never changed or deleted.
- On a Mac, directories in Documents, Desktop and Downloads are not looked at for the list, as macOS would ask you about it. Sessions there are grouped by the name of their directory, so subdirectories and worktrees of one repository can stand apart, and a directory that is gone is only noticed when you open the session.
- To search quickly, what you and the agent wrote is copied to `~/.shikigami/sessions.sqlite`, which only your user can read. The output of tools is not copied. When a transcript is deleted, its copy goes at the next look.
- Nothing is sent anywhere, and nothing of it is logged.
- The first look reads all transcripts in the background: about a minute for 15 GB. After that only what was added is read. Delete the database at any time to start again. Pins and the options of sessions that are closed are lost with it.

## Limits

- macOS, Linux and Windows. A new tab needs Rex, tmux, Terminal, iTerm or Ghostty on a Mac, or a terminal of Windows. While any Codex is open on Windows, it cannot be told which conversation it has, so closed Codex sessions are not opened.
- Codex does not tell whether a session is working, so the app always asks before it closes one. Shikigami does not store the full Codex command line.
- When you reopen a group session in the Mac app or run `shikigami open`, Shikigami checks the permission profile recorded in the last Codex turn. It passes `-p <name>` only if the matching local `<name>.config.toml` defines that permission profile and makes it the default. Otherwise Codex resolves the saved permissions itself.
- Sessions open in the Claude or Codex desktop app are listed. Close them there.
- Sessions on other computers are not listed.
