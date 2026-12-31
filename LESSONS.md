# Lessons

What went wrong once and must not again. Three lines each: the rule, why, and what happened. One page at most: what a test can hold goes into a test, and an entry that no longer helps goes out.

- **A red check is dealt with on the day it turns red, or removed.**
  Why: once it is always red, nobody sees when something is really broken.
  Seen: the check of the released Mac app failed for seven releases, 0.31.0 to 0.34.0. The app was fine. The check could not give its disk image back.

- **A chat app that is broken holds up nothing but its own line.**
  Why: people use one or two of them, and the leftovers of another must not cost them the whole app.
  Seen: the app could not connect because the remains of one tool did not answer ([#571](https://github.com/leeguooooo/shikigami/issues/571)). Held by "a program that hangs keeps neither the greeting nor anything else waiting" in `test/oncall-app.test.ts`.

- **"Could not look" is never shown as "there is nothing" or "all is well".**
  Why: the user stops looking, and the fault stays.
  Seen: where GitHub could not be reached, nobody learned that updates had stopped ([#593](https://github.com/leeguooooo/shikigami/pull/593)). Held by "never as up to date" in `test/auto-update.test.ts`.

- **No release of the Mac app without its small updates.**
  Why: everybody loads the whole app instead, 97 MB for each of several releases a day.
  Seen: when an older archive loaded too slowly, the build went on without them and said so only in its log ([#586](https://github.com/leeguooooo/shikigami/pull/586)). Held by `app/archives.sh check`.

- **What people download has a limit, and raising it is a decision.**
  Why: it grows a little with every change, and nobody notices.
  Seen: the archive of the Mac app went from 30 to 97 MB with 0.31.0, when the command line came along for both kinds of Mac. Held by the sizes in `ci.yml` and `app.yml`.

- **Somebody else's program gets a time limit, and a way on without it.**
  Why: it can stand still without an error, and then so do we.
  Seen: Homebrew stopped for good while it installed an update ([0.89.2](docs/releases/v0.89.2.md)).
